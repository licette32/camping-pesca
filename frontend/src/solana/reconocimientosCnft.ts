import { PublicKey, Transaction, type Connection, type Keypair, type TransactionInstruction } from '@solana/web3.js';
import { address, createNoopSigner } from '@solana/kit';
import { fetchMaybeParcela, getCrearReservaInstruction } from '../../clients/js/src/generated';
import { pdaCamping, pdaParcela, pdaReserva } from './pdas';
import { ENDPOINT, rpc } from './conexion';
import { aWeb3 as aWeb3Kit, confirmarEnvio, type WalletFirma, type OpcionesEnvio } from './tx';
import { comprobarDevnet, comprobarPrograma } from './seguridad';
import { nombreCampingValido, personasValidas, nochesValidas, idValido } from './validaciones';
import { HITOS, hitoAlcanzado, uriMetadata, yaEmitido } from './certificados';
import { crearUmi, idDesdeTransaccion, infoArbol, ixsArbol, ixsCertificado, ixsColeccion, leerEmitidos } from './certificadoCnft';

export type ConfigCnft = { coleccion: string; arbol: string; uri: string };

const umi = crearUmi(ENDPOINT);

const clave = (wallet: string) => 'reconocimientos-cnft:' + wallet;

export function leerConfigCnft(wallet: string): ConfigCnft | null {
  try {
    const valor = localStorage.getItem(clave(wallet));
    return valor ? JSON.parse(valor) as ConfigCnft : null;
  } catch {
    return null;
  }
}

export function guardarConfigCnft(wallet: string, config: ConfigCnft | null) {
  try {
    if (config) localStorage.setItem(clave(wallet), JSON.stringify(config));
    else localStorage.removeItem(clave(wallet));
  } catch {
    return;
  }
}

function publica(valor: string, etiqueta: string): PublicKey {
  try {
    return new PublicKey(valor.trim());
  } catch {
    throw new Error(etiqueta + ' no es una dirección válida de Solana.');
  }
}

async function enviarTx(
  ixs: TransactionInstruction[],
  wallet: WalletFirma,
  connection: Connection,
  opciones: OpcionesEnvio = {},
  firmantes: Keypair[] = [],
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
  opciones.onEstado?.('firma');
  const firma = await wallet.sendTransaction(tx, connection, { signers: firmantes, preflightCommitment: 'confirmed' });
  opciones.onEstado?.('confirmacion');
  return confirmarEnvio(connection, { signature: firma, blockhash, lastValidBlockHeight });
}

export const leerCertificadosCnft = (coleccion: string, camping: string) => leerEmitidos(umi, coleccion, camping);

export async function validarArbol(arbol: string, wallet: string) {
  publica(arbol, 'El árbol');
  let info;
  try {
    info = await infoArbol(umi, arbol.trim());
  } catch {
    throw new Error('Esa dirección no es un árbol de Bubblegum en esta red.');
  }
  if (!info.publico && info.creador !== wallet) throw new Error('El árbol no es público y tu wallet no es su creador.');
  if (info.capacidad < 32) throw new Error('El árbol tiene menos de 32 hojas; usa profundidad 5 o superior.');
  if (info.emitidos >= info.capacidad) throw new Error('El árbol está lleno.');
  return info;
}

export async function crearArbolPublico(wallet: WalletFirma, connection: Connection, opciones?: OpcionesEnvio) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  await comprobarDevnet(connection);
  const a = await ixsArbol(umi, wallet.publicKey);
  const antes = await connection.getBalance(wallet.publicKey, 'confirmed').catch(() => null);
  const firma = await enviarTx(a.ixs, wallet, connection, opciones, [a.firmante]);
  const despues = await connection.getBalance(wallet.publicKey, 'confirmed').catch(() => null);
  return { firma, arbol: a.direccion, costoSol: antes === null || despues === null ? null : (antes - despues) / 1e9 };
}

export async function crearColeccionCnft(wallet: WalletFirma, connection: Connection, nombreCamping: string, uri: string, opciones?: OpcionesEnvio) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  await comprobarDevnet(connection);
  uri = uriMetadata(uri);
  const c = ixsColeccion(umi, wallet.publicKey, 'Reconocimientos ' + nombreCampingValido(nombreCamping), uri);
  const firma = await enviarTx(c.ixs, wallet, connection, opciones, [c.firmante]);
  return { firma, coleccion: c.direccion, uri };
}

export async function registrarReservaConCnft(
  wallet: WalletFirma,
  connection: Connection,
  config: ConfigCnft,
  adminCamping: string,
  parcelaId: bigint | number | string,
  cantidadPersonas: number,
  noches: number,
  destino: string,
  opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const pid = idValido(parcelaId);
  cantidadPersonas = personasValidas(cantidadPersonas);
  noches = nochesValidas(noches);
  const cliente = publica(destino, 'La wallet del reconocimiento');
  if (!config.arbol.trim() || !config.coleccion.trim()) throw new Error('Configura el árbol y la colección en la vista cNFTs.');
  await comprobarPrograma(connection);

  const pescador = createNoopSigner(address(wallet.publicKey.toBase58()));
  const camping = pdaCamping(address(adminCamping.trim()));
  const parcela = pdaParcela(camping, pid);
  const cuenta = await fetchMaybeParcela(rpc, parcela);
  if (!cuenta.exists) throw new Error('La parcela no existe.');
  const rid = cuenta.data.totalReservas + 1n;
  const reserva = pdaReserva(parcela, rid);
  const ixs = [aWeb3Kit(getCrearReservaInstruction({ camping, parcela, reserva, pescador, cantidadPersonas, noches }))];

  const activas = Number(cuenta.data.reservasActivas) + 1;
  const hito = hitoAlcanzado(activas);
  let emitido: number | null = null;

  if (hito) {
    await validarArbol(config.arbol, wallet.publicKey.toBase58());
    const uri = uriMetadata(config.uri);
    const campingDir = camping.toString();
    if (!yaEmitido(campingDir, Number(pid), hito, await leerCertificadosCnft(config.coleccion, campingDir))) {
      ixs.push(...ixsCertificado(umi, wallet.publicKey, config.arbol, config.coleccion, cliente, hito, Number(pid), uri));
      emitido = hito;
    }
  }

  const antes = await connection.getBalance(wallet.publicKey, 'confirmed').catch(() => null);
  const firma = await enviarTx(ixs, wallet, connection, opciones);
  const despues = await connection.getBalance(wallet.publicKey, 'confirmed').catch(() => null);
  return {
    firma,
    hito: emitido,
    reservasActivas: activas,
    proximo: HITOS.find((h) => h > activas) ?? null,
    costoSol: antes === null || despues === null ? null : (antes - despues) / 1e9,
    id: emitido ? await idDesdeTransaccion(umi, firma) : null,
  };
}
