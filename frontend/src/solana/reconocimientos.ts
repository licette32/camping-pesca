import { PublicKey, Transaction, type Connection, type Keypair, type TransactionInstruction } from '@solana/web3.js';
import { address, createNoopSigner } from '@solana/kit';
import { fetchMaybeCamping, fetchMaybeParcela, getCrearReservaInstruction } from '../../clients/js/src/generated';
import { pdaCamping, pdaParcela, pdaReserva } from './pdas';
import { ENDPOINT, rpc } from './conexion';
import { aWeb3, confirmarEnvio, type OpcionesEnvio, type WalletFirma } from './tx';
import { comprobarPrograma } from './seguridad';
import { idValido, nombreCampingValido, nochesValidas, personasValidas } from './validaciones';
import { HITOS, hitoAlcanzado, uriMetadata, yaEmitido } from './certificados';
import { crearUmi, ixsCertificado, ixsColeccion, leerEmitidos } from './certificadoCore';

export type ConfigReconocimientos = { coleccion: string; uri: string };

const umi = crearUmi(ENDPOINT);
const clave = (wallet: string) => 'reconocimientos:' + wallet;

export function leerConfig(wallet: string): ConfigReconocimientos | null {
  try { const valor = localStorage.getItem(clave(wallet)); return valor ? JSON.parse(valor) : null; } catch { return null; }
}

export function guardarConfig(wallet: string, config: ConfigReconocimientos | null) {
  try { if (config) localStorage.setItem(clave(wallet), JSON.stringify(config)); else localStorage.removeItem(clave(wallet)); } catch { return; }
}

function publica(valor: string, etiqueta: string): PublicKey {
  try { return new PublicKey(valor.trim()); } catch { throw new Error(etiqueta + ' no es una dirección válida de Solana.'); }
}

async function enviarIxs(ixs: TransactionInstruction[], wallet: WalletFirma, connection: Connection, opciones: OpcionesEnvio = {}, firmantes: Keypair[] = []) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  await comprobarPrograma(connection);
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: wallet.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
  opciones.onEstado?.('firma');
  const firma = await wallet.sendTransaction(tx, connection, { signers: firmantes, preflightCommitment: 'confirmed' });
  opciones.onEstado?.('confirmacion');
  return confirmarEnvio(connection, { signature: firma, blockhash, lastValidBlockHeight });
}

export const leerCertificados = (coleccion: string) => leerEmitidos(umi, coleccion);

export async function crearColeccion(wallet: WalletFirma, connection: Connection, nombreCamping: string, uri: string, opciones?: OpcionesEnvio) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  uri = uriMetadata(uri);
  const c = ixsColeccion(umi, wallet.publicKey, 'Reconocimientos ' + nombreCampingValido(nombreCamping), uri);
  const firma = await enviarIxs(c.ixs, wallet, connection, opciones, [c.firmante]);
  return { firma, coleccion: c.direccion, uri };
}

export async function emitirCertificado(
  wallet: WalletFirma, connection: Connection, config: ConfigReconocimientos,
  adminCamping: string, parcelaId: bigint | number | string, hito: number, destino: string, opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const pid = idValido(parcelaId);
  if (!HITOS.some((item) => item === hito)) throw new Error('El hito indicado no es válido.');
  const cliente = publica(destino, 'La wallet del pescador');

  const camping = pdaCamping(address(adminCamping.trim()));
  const parcela = pdaParcela(camping, pid);
  const cCuenta = await fetchMaybeCamping(rpc, camping);
  const pCuenta = await fetchMaybeParcela(rpc, parcela);
  if (!cCuenta.exists || !pCuenta.exists) throw new Error('No se encontró el camping o la parcela indicada.');
  if (pCuenta.data.reservasActivas < BigInt(hito)) throw new Error(`La parcela tiene ${pCuenta.data.reservasActivas.toString()} reservas activas; el reconocimiento requiere ${hito}.`);
  if (yaEmitido(camping, Number(pid), hito, await leerCertificados(config.coleccion))) throw new Error('Esta parcela ya tiene ese reconocimiento.');

  const cert = ixsCertificado(umi, wallet.publicKey, config.coleccion, cliente, {
    hito, idParcela: Number(pid), sector: pCuenta.data.sector, camping, negocio: cCuenta.data.nombre,
  }, config.uri);
  const firma = await enviarIxs(cert.ixs, wallet, connection, opciones, [cert.firmante]);
  return { firma, certificado: cert.direccion };
}

export async function crearReservaConReconocimiento(
  wallet: WalletFirma, connection: Connection, config: ConfigReconocimientos,
  adminCamping: string, parcelaId: bigint | number | string, cantidadPersonas: number, noches: number, destino: string,
  opciones?: OpcionesEnvio,
) {
  if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
  const pid = idValido(parcelaId);
  cantidadPersonas = personasValidas(cantidadPersonas); noches = nochesValidas(noches);
  const cliente = publica(destino, 'La wallet del reconocimiento');

  const pescador = createNoopSigner(address(wallet.publicKey.toBase58()));
  const camping = pdaCamping(address(adminCamping.trim()));
  const parcela = pdaParcela(camping, pid);
  const cCuenta = await fetchMaybeCamping(rpc, camping);
  const pCuenta = await fetchMaybeParcela(rpc, parcela);
  if (!cCuenta.exists || !pCuenta.exists) throw new Error('No se encontró el camping o la parcela indicada.');

  const rid = pCuenta.data.totalReservas + 1n;
  const reserva = pdaReserva(parcela, rid);
  const ixs = [aWeb3(getCrearReservaInstruction({ camping, parcela, reserva, pescador, cantidadPersonas, noches }))];
  const firmantes: Keypair[] = [];

  const activas = Number(pCuenta.data.reservasActivas) + 1;
  const hito = hitoAlcanzado(activas);
  let certificado: { hito: number; direccion: string } | null = null;

  if (hito !== null && !yaEmitido(camping, Number(pid), hito, await leerCertificados(config.coleccion))) {
    const cert = ixsCertificado(umi, wallet.publicKey, config.coleccion, cliente, {
      hito, idParcela: Number(pid), sector: pCuenta.data.sector, camping, negocio: cCuenta.data.nombre,
    }, config.uri);
    ixs.push(...cert.ixs); firmantes.push(cert.firmante);
    certificado = { hito, direccion: cert.direccion };
  }

  const firma = await enviarIxs(ixs, wallet, connection, opciones, firmantes);
  const proximo = HITOS.find((item) => item > activas) ?? null;
  return { firma, certificado, activas, proximo };
}
