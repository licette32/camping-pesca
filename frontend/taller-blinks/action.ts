import { address, createNoopSigner } from '@solana/kit';
import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import {
  CAMPING_DISCRIMINATOR,
  CAMPING_PESCA_PROGRAM_ADDRESS,
  CREAR_RESERVA_DISCRIMINATOR,
  PARCELA_DISCRIMINATOR,
  getCampingDecoder,
  getCrearReservaInstruction,
  getParcelaDecoder,
} from '../clients/js/src/generated';
import { pdaCamping, pdaParcela, pdaReserva } from '../src/solana/pdas';
import { comprobarPrograma } from '../src/solana/seguridad';
import { aWeb3 } from '../src/solana/tx';
import { idValido, nochesValidas, personasValidas, sectorValido } from '../src/solana/validaciones';

export type Config = {
  owner: PublicKey;
  pescador: PublicKey;
  parcelaId: bigint;
  sector: string;
  cantidadPersonas: number;
  noches: number;
  origen: string;
};

export class Problema extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export function clave(s: unknown): PublicKey {
  if (typeof s !== 'string') throw new Problema(400, 'Se requiere account en base58.');
  try {
    const p = new PublicKey(s);
    if (p.toBase58() !== s) throw Error();
    return p;
  } catch {
    throw new Problema(400, 'Dirección pública inválida.');
  }
}

export function configuracion(): Config {
  if (!process.env.BLINK_OWNER?.trim())
    throw Error('Completa BLINK_OWNER con la pública del admin del camping.');
  if (!process.env.BLINK_PESCADOR?.trim())
    throw Error('Completa BLINK_PESCADOR con la pública de tu wallet pescadora.');
  const owner = clave(process.env.BLINK_OWNER.trim());
  const pescador = clave(process.env.BLINK_PESCADOR.trim());
  const parcelaId = idValido(process.env.BLINK_PARCELA ?? '2');
  const sector = sectorValido(process.env.BLINK_SECTOR ?? 'Muelle Sur');
  const cantidadPersonas = personasValidas(Number(process.env.BLINK_CANTIDAD_PERSONAS ?? '2'));
  const noches = nochesValidas(Number(process.env.BLINK_NOCHES ?? '2'));
  const origen = new URL(process.env.BLINK_ORIGEN ?? 'http://localhost:5173').origin;
  return { owner, pescador, parcelaId, sector, cantidadPersonas, noches, origen };
}

export function metadata(c: Config) {
  return {
    type: 'action',
    title: 'Reserva rápida · Camping de Pesca',
    icon: c.origen + '/reserva-rapida.svg',
    label: 'Reservar parcela',
    description: `Devnet · Parcela #${c.parcelaId} (${c.sector}) · ${c.cantidadPersonas} personas · ${c.noches} noches. Prepara una reserva on-chain; no cobra SOL. Firma la wallet del pescador.`,
  };
}

export function instruccion(c: Config, idReserva: bigint) {
  const pescador = createNoopSigner(address(c.pescador.toBase58()));
  const camping = pdaCamping(address(c.owner.toBase58()));
  const parcela = pdaParcela(camping, c.parcelaId);
  const reserva = pdaReserva(parcela, idReserva);
  return {
    direcciones: { camping, parcela, reserva },
    ix: aWeb3(
      getCrearReservaInstruction({
        camping,
        parcela,
        reserva,
        pescador,
        cantidadPersonas: c.cantidadPersonas,
        noches: c.noches,
      }),
    ),
  };
}

export async function preparar(c: Config, cuenta: unknown, rpc: Connection) {
  const firmante = clave(cuenta);
  if (!firmante.equals(c.pescador))
    throw new Problema(403, 'Esta reserva la firma la wallet del pescador configurada.');
  await comprobarPrograma(rpc);
  return prepararVerificada(c, rpc);
}

export async function prepararVerificada(
  c: Config,
  rpc: Pick<Connection, 'getMultipleAccountsInfo' | 'getLatestBlockhash'>,
) {
  const camping = pdaCamping(address(c.owner.toBase58()));
  const parcela = pdaParcela(camping, c.parcelaId);
  const [infoCamping, infoParcela] = await rpc.getMultipleAccountsInfo(
    [new PublicKey(camping), new PublicKey(parcela)],
    'confirmed',
  );
  if (!infoCamping) throw new Problema(404, 'No existe el camping del admin indicado.');
  if (!infoParcela) throw new Problema(409, 'La parcela indicada no existe o está cerrada.');

  const programa = new PublicKey(CAMPING_PESCA_PROGRAM_ADDRESS);
  if (
    !infoCamping.owner.equals(programa) ||
    !infoParcela.owner.equals(programa) ||
    !infoCamping.data.subarray(0, 8).equals(Buffer.from(CAMPING_DISCRIMINATOR)) ||
    !infoParcela.data.subarray(0, 8).equals(Buffer.from(PARCELA_DISCRIMINATOR))
  )
    throw new Problema(409, 'Las cuentas no corresponden al programa y tipo esperados.');

  const campingLeido = getCampingDecoder().decode(infoCamping.data);
  const parcelaLeida = getParcelaDecoder().decode(infoParcela.data);
  if (
    campingLeido.admin !== c.owner.toBase58() ||
    parcelaLeida.camping !== camping ||
    parcelaLeida.id !== c.parcelaId ||
    parcelaLeida.sector !== c.sector
  )
    throw new Problema(409, 'El camping y la parcela no coinciden con la tarjeta.');
  if (c.cantidadPersonas > parcelaLeida.capacidadPersonas)
    throw new Problema(
      409,
      'Capacidad excedida: la parcela admite hasta ' + parcelaLeida.capacidadPersonas + ' personas.',
    );

  const idReserva = parcelaLeida.totalReservas + 1n;
  const { direcciones, ix } = instruccion(c, idReserva);
  const [reserva] = await rpc.getMultipleAccountsInfo([new PublicKey(direcciones.reserva)], 'confirmed');
  if (reserva)
    throw new Problema(409, 'La reserva calculada ya existe; vuelve a consultar el contador.');

  const vigencia = await rpc.getLatestBlockhash('confirmed');
  const tx = new Transaction({ feePayer: c.pescador, ...vigencia }).add(ix);
  return {
    type: 'transaction',
    transaction: tx
      .serialize({ requireAllSignatures: false, verifySignatures: false })
      .toString('base64'),
    message: `Reserva rápida en Devnet: parcela #${c.parcelaId}, ${c.cantidadPersonas} personas, ${c.noches} noches.`,
    parcela: direcciones.parcela,
    parcelaId: c.parcelaId.toString(),
    idReserva: idReserva.toString(),
  };
}

export const DISCRIMINADOR_RESERVA = CREAR_RESERVA_DISCRIMINATOR;
