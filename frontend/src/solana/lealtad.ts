import { Keypair, PublicKey, Transaction, type Connection, type TransactionInstruction } from '@solana/web3.js';
import { getAccount, TokenAccountNotFoundError, TOKEN_2022_PROGRAM_ID } from '@solana/spl-token';
import { address, createNoopSigner } from '@solana/kit';
import { getCrearReservaInstruction, getCancelarReservaInstruction, fetchMaybeParcela, fetchMaybeReserva } from '../../clients/js/src/generated';
import { pdaCamping, pdaParcela, pdaReserva } from './pdas';
import { rpc } from './conexion';
import { aWeb3, confirmarEnvio, type WalletFirma, type OpcionesEnvio } from './tx';
import { comprobarDevnet, comprobarPrograma } from './seguridad';
import { idValido, personasValidas, nochesValidas, texto } from './validaciones';
import { ata, aTokens, cashbackBase, ixsCrearToken, ixsCashback, ixRecuperar, metadataDe, tamanoMint, TOKENS_POR_NOCHE_INICIAL } from './cashback';

export type ConfigCashback = { mint: string; tokensPorNoche: number };

const clave = (wallet: string) => 'cashback:' + wallet;
export function leerConfig(wallet: string): ConfigCashback | null {
  try {
    const valor = localStorage.getItem(clave(wallet));
    if (!valor) return null;
    const config = JSON.parse(valor) as ConfigCashback;
    return typeof config.mint === 'string' && config.mint.trim() && Number.isFinite(config.tokensPorNoche) && config.tokensPorNoche > 0 ? config : null;
  } catch { return null; }
}
export function guardarConfig(wallet: string, config: ConfigCashback) {
  try { localStorage.setItem(clave(wallet), JSON.stringify(config)); } catch { /* sin almacenamiento disponible */ }
}
export function borrarConfig(wallet: string) {
  try { localStorage.removeItem(clave(wallet)); } catch { /* sin almacenamiento disponible */ }
}

function publica(valor: string, etiqueta: string): PublicKey {
  try { return new PublicKey(valor.trim()); } catch { throw new Error(etiqueta + ' no es una dirección válida de Solana.'); }
}

async function enviarTx(ixs: TransactionInstruction[], wallet: WalletFirma, connection: Connection, opciones: OpcionesEnvio = {}, firmantes: Keypair[] = []) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
  opciones.onEstado?.('firma');
  const firma = await wallet.sendTransaction(tx, connection, { signers: firmantes, preflightCommitment: 'confirmed' });
  opciones.onEstado?.('confirmacion');
  return confirmarEnvio(connection, { signature: firma, blockhash, lastValidBlockHeight });
}

async function saldoBase(connection: Connection, mint: PublicKey, owner: PublicKey): Promise<bigint> {
  try { return (await getAccount(connection, ata(mint, owner), 'confirmed', TOKEN_2022_PROGRAM_ID)).amount; }
  catch (error) { if (error instanceof TokenAccountNotFoundError) return 0n; throw error; }
}

export async function saldoCashback(connection: Connection, mint: string, wallet: string): Promise<number> {
  return aTokens(await saldoBase(connection, publica(mint, 'El token'), publica(wallet, 'La wallet')));
}

export async function crearTokenCashback(wallet: WalletFirma, connection: Connection, nombreNegocio: string, simbolo: string, opciones?: OpcionesEnvio) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  await comprobarDevnet(connection);
  const negocio = wallet.publicKey;
  const mint = Keypair.generate();
  const metadata = metadataDe(mint.publicKey, negocio, texto(nombreNegocio, 'El nombre del negocio', 32), texto(simbolo, 'El símbolo', 10));
  const renta = await connection.getMinimumBalanceForRentExemption(tamanoMint(metadata).totalLen);
  const firma = await enviarTx(ixsCrearToken(negocio, mint.publicKey, metadata, renta), wallet, connection, opciones, [mint]);
  return { firma, mint: mint.publicKey.toBase58() };
}

export async function registrarVentaConCashback(
  wallet: WalletFirma, connection: Connection, config: ConfigCashback,
  adminCamping: string, parcelaId: bigint | number | string, cantidadPersonas: number, noches: number, destino: string,
  opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const pid = idValido(parcelaId); cantidadPersonas = personasValidas(cantidadPersonas); noches = nochesValidas(noches);
  const mint = publica(config.mint, 'El token de cashback');
  const cliente = publica(destino, 'La wallet de recompensa');
  if (cliente.equals(wallet.publicKey)) throw new Error('La recompensa debe ir a una wallet distinta de la del negocio.');

  const cantidad = cashbackBase(noches, config.tokensPorNoche);
  if (cantidad === 0n) throw new Error('El importe es muy bajo para generar cashback con esta regla.');
  if (await saldoBase(connection, mint, wallet.publicKey) < cantidad) throw new Error('La reserva de cashback no alcanza para esta reserva.');
  await comprobarPrograma(connection);

  const owner = createNoopSigner(address(wallet.publicKey.toBase58()));
  const camping = pdaCamping(address(adminCamping.trim()));
  const parcela = pdaParcela(camping, pid);
  const cuentaParcela = await fetchMaybeParcela(rpc, parcela);
  if (!cuentaParcela.exists) throw new Error('La parcela no existe.');
  const rid = cuentaParcela.data.totalReservas + 1n;
  const reserva = pdaReserva(parcela, rid);
  const ixReserva = aWeb3(getCrearReservaInstruction({ camping, parcela, reserva, pescador: owner, cantidadPersonas, noches }));

  const firma = await enviarTx([ixReserva, ...ixsCashback(wallet.publicKey, mint, cliente, cantidad)], wallet, connection, opciones);
  return { firma, cashback: aTokens(cantidad), reserva: rid };
}

export async function hacerDevolucionConCashback(
  wallet: WalletFirma, connection: Connection, config: ConfigCashback,
  adminCamping: string, parcelaId: bigint | number | string, reservaId: bigint | number | string, destino: string,
  opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const pid = idValido(parcelaId); const rid = idValido(reservaId);
  const mint = publica(config.mint, 'El token de cashback');
  const cliente = publica(destino, 'La wallet de recompensa');
  await comprobarPrograma(connection);

  const owner = createNoopSigner(address(wallet.publicKey.toBase58()));
  const camping = pdaCamping(address(adminCamping.trim()));
  const parcela = pdaParcela(camping, pid);
  const reserva = pdaReserva(parcela, rid);
  const cuentaReserva = await fetchMaybeReserva(rpc, reserva);
  if (!cuentaReserva.exists) throw new Error('Esa reserva no existe o ya fue cancelada.');

  const disponible = await saldoBase(connection, mint, cliente);
  const calculado = cashbackBase(cuentaReserva.data.noches, config.tokensPorNoche);
  const recuperar = calculado < disponible ? calculado : disponible;

  const ixs = [aWeb3(getCancelarReservaInstruction({ parcela, reserva, pescador: owner }))];
  if (recuperar > 0n) ixs.push(ixRecuperar(wallet.publicKey, mint, cliente, recuperar));

  const firma = await enviarTx(ixs, wallet, connection, opciones);
  return { firma, recuperado: aTokens(recuperar), noches: cuentaReserva.data.noches };
}

export { TOKENS_POR_NOCHE_INICIAL };
