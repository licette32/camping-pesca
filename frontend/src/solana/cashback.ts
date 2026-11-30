import { PublicKey, SystemProgram, type TransactionInstruction } from '@solana/web3.js';
import {
  TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID, ExtensionType, getMintLen, TYPE_SIZE, LENGTH_SIZE,
  getAssociatedTokenAddressSync, createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMetadataPointerInstruction, createInitializePermanentDelegateInstruction,
  createInitializeMintInstruction, createMintToCheckedInstruction, createTransferCheckedInstruction,
} from '@solana/spl-token';
import { createInitializeInstruction, pack, type TokenMetadata } from '@solana/spl-token-metadata';

export const DECIMALES = 2;
export const RESERVA_INICIAL = 1_000_000;
export const TOKENS_POR_NOCHE_INICIAL = 5;
const UNIDAD_BASE = 10n ** BigInt(DECIMALES);

/** Tokens legibles -> unidades base, truncando a 2 decimales (redondeo hacia abajo). */
export function tokensABase(valor: number | string): bigint {
  const texto = String(valor).trim();
  const coincidencia = /^(\d+)(?:\.(\d+))?$/.exec(texto);
  if (!coincidencia) throw new Error('La cantidad de tokens debe ser un número positivo con hasta 2 decimales.');
  const centavos = (coincidencia[2] ?? '').slice(0, DECIMALES).padEnd(DECIMALES, '0');
  return BigInt(coincidencia[1]) * UNIDAD_BASE + BigInt(centavos);
}

/** Unidades base -> tokens legibles. */
export const aTokens = (base: bigint) => Number(base) / Number(UNIDAD_BASE);

/** Regla del taller: noches × tokens por noche, en unidades base con bigint. */
export function cashbackBase(noches: number, tokensPorNoche: number | string): bigint {
  if (!Number.isSafeInteger(noches) || noches < 1) throw new Error('Las noches deben ser un entero positivo.');
  return BigInt(noches) * tokensABase(tokensPorNoche);
}

/** ATA de Token-2022: deriva de (owner, programa de tokens, mint). */
export const ata = (mint: PublicKey, owner: PublicKey) =>
  getAssociatedTokenAddressSync(mint, owner, false, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);

/** Bytes de la cuenta mint y bytes totales cuando se le agrega la metadata. */
export function tamanoMint(metadata: TokenMetadata) {
  const mintLen = getMintLen([ExtensionType.MetadataPointer, ExtensionType.PermanentDelegate]);
  const metadataLen = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  return { mintLen, totalLen: mintLen + metadataLen };
}

export function metadataDe(mint: PublicKey, negocio: PublicKey, nombre: string, simbolo: string): TokenMetadata {
  return { mint, updateAuthority: negocio, name: nombre, symbol: simbolo, uri: '', additionalMetadata: [] };
}

export function ixsCrearToken(negocio: PublicKey, mint: PublicKey, metadata: TokenMetadata, lamports: number): TransactionInstruction[] {
  const { mintLen } = tamanoMint(metadata);
  const reserva = ata(mint, negocio);
  return [
    SystemProgram.createAccount({ fromPubkey: negocio, newAccountPubkey: mint, space: mintLen, lamports, programId: TOKEN_2022_PROGRAM_ID }),
    createInitializeMetadataPointerInstruction(mint, negocio, mint, TOKEN_2022_PROGRAM_ID),
    createInitializePermanentDelegateInstruction(mint, negocio, TOKEN_2022_PROGRAM_ID),
    createInitializeMintInstruction(mint, DECIMALES, negocio, null, TOKEN_2022_PROGRAM_ID),
    createInitializeInstruction({
      programId: TOKEN_2022_PROGRAM_ID, metadata: mint, updateAuthority: negocio, mint, mintAuthority: negocio,
      name: metadata.name, symbol: metadata.symbol, uri: metadata.uri,
    }),
    createAssociatedTokenAccountIdempotentInstruction(negocio, reserva, negocio, mint, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID),
    createMintToCheckedInstruction(mint, reserva, negocio, tokensABase(RESERVA_INICIAL), DECIMALES, [], TOKEN_2022_PROGRAM_ID),
  ];
}

export function ixsCashback(negocio: PublicKey, mint: PublicKey, cliente: PublicKey, cantidad: bigint): TransactionInstruction[] {
  const destino = ata(mint, cliente);
  return [
    createAssociatedTokenAccountIdempotentInstruction(negocio, destino, cliente, mint, TOKEN_2022_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID),
    createTransferCheckedInstruction(ata(mint, negocio), mint, destino, negocio, cantidad, DECIMALES, [], TOKEN_2022_PROGRAM_ID),
  ];
}

export function ixRecuperar(negocio: PublicKey, mint: PublicKey, cliente: PublicKey, cantidad: bigint): TransactionInstruction {
  return createTransferCheckedInstruction(ata(mint, cliente), mint, ata(mint, negocio), negocio, cantidad, DECIMALES, [], TOKEN_2022_PROGRAM_ID);
}
