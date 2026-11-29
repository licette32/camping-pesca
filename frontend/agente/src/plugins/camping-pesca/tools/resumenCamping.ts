import { address, createSolanaRpc } from "@solana/kit";
import { SolanaAgentKit } from "solana-agent-kit";
import {
  fetchAllMaybeParcela,
  fetchAllMaybeReserva,
  fetchMaybeCamping,
} from "../../../../../clients/js/src/generated";
import { pdaCamping, pdaParcela, pdaReserva } from "../../../../../src/solana/pdas";

type EntradaResumen = { owner?: string };

type ReservaResumen = {
  direccion: string;
  id: string;
  pescador: string;
  cantidadPersonas: number;
  noches: number;
};

type ParcelaResumen = {
  direccion: string;
  id: string;
  sector: string;
  capacidadPersonas: number;
  reservasActivas: number;
  totalReservas: number;
  reservasEncontradas: number;
  noches: number;
  reservas: ReservaResumen[];
};

const MAX_SEGURO = BigInt(Number.MAX_SAFE_INTEGER);

function ownerEfectivo(input?: EntradaResumen): string {
  const owner = input?.owner ?? process.env.OWNER;
  if (!owner) {
    throw new Error("Falta OWNER: public key del admin del camping.");
  }
  return owner;
}

function aNumeroSeguro(valor: bigint, campo: string): number {
  if (valor < 0n || valor > MAX_SEGURO) {
    throw new Error(`${campo} no cabe en un number sin perder precisión.`);
  }
  return Number(valor);
}

function idsHistoricos(contador: number): number[] {
  return Array.from({ length: contador }, (_, indice) => indice + 1);
}

function idComoTexto(valor: bigint): string {
  return valor.toString();
}

function resumenDestacado(parcela: ParcelaResumen) {
  return {
    id: parcela.id,
    sector: parcela.sector,
    direccion: parcela.direccion,
    reservas: parcela.reservasEncontradas,
    noches: parcela.noches,
  };
}

export async function resumenCamping(
  agent: SolanaAgentKit,
  input?: EntradaResumen
) {
  const owner = ownerEfectivo(input);
  const rpc = createSolanaRpc(agent.connection.rpcEndpoint);
  const direccion = pdaCamping(address(owner));
  const camping = await fetchMaybeCamping(rpc, direccion);

  if (!camping.exists) {
    return {
      existe: false,
      motivo: `No existe un camping para el admin ${owner} en la red configurada.`,
    };
  }

  const totalParcelasHistoricas = aNumeroSeguro(
    camping.data.totalParcelas,
    "totalParcelas"
  );
  const direccionesParcela = idsHistoricos(totalParcelasHistoricas).map((id) =>
    pdaParcela(direccion, id)
  );
  const cuentasParcela = direccionesParcela.length
    ? await fetchAllMaybeParcela(rpc, direccionesParcela)
    : [];

  const parcelas: ParcelaResumen[] = [];

  for (const cuentaParcela of cuentasParcela) {
    if (!cuentaParcela.exists) continue;

    const totalReservasHistoricas = aNumeroSeguro(
      cuentaParcela.data.totalReservas,
      "totalReservas"
    );
    const direccionesReserva = idsHistoricos(totalReservasHistoricas).map((id) =>
      pdaReserva(cuentaParcela.address, id)
    );
    const cuentasReserva = direccionesReserva.length
      ? await fetchAllMaybeReserva(rpc, direccionesReserva)
      : [];

    const reservas: ReservaResumen[] = cuentasReserva.flatMap((cuenta) =>
      cuenta.exists
        ? [
            {
              direccion: cuenta.address,
              id: idComoTexto(cuenta.data.id),
              pescador: cuenta.data.pescador,
              cantidadPersonas: cuenta.data.cantidadPersonas,
              noches: cuenta.data.noches,
            },
          ]
        : []
    );

    parcelas.push({
      direccion: cuentaParcela.address,
      id: idComoTexto(cuentaParcela.data.id),
      sector: cuentaParcela.data.sector,
      capacidadPersonas: cuentaParcela.data.capacidadPersonas,
      reservasActivas: aNumeroSeguro(
        cuentaParcela.data.reservasActivas,
        "reservasActivas"
      ),
      totalReservas: totalReservasHistoricas,
      reservasEncontradas: reservas.length,
      noches: reservas.reduce((suma, reserva) => suma + reserva.noches, 0),
      reservas,
    });
  }

  const reservas = parcelas.flatMap((parcela) => parcela.reservas);
  const maxReservas = parcelas.reduce(
    (maximo, parcela) => Math.max(maximo, parcela.reservasEncontradas),
    0
  );
  const empatadas = maxReservas
    ? parcelas.filter((parcela) => parcela.reservasEncontradas === maxReservas)
    : [];
  const hayEmpate = empatadas.length > 1;

  return {
    existe: true,
    direccion,
    nombre: camping.data.nombre,
    admin: camping.data.admin,
    total_parcelas: parcelas.length,
    total_parcelas_historicas: totalParcelasHistoricas,
    total_reservas_activas: reservas.length,
    total_reservas_historicas: parcelas.reduce(
      (suma, parcela) => suma + parcela.totalReservas,
      0
    ),
    noches_totales: reservas.reduce((suma, reserva) => suma + reserva.noches, 0),
    personas_totales: reservas.reduce(
      (suma, reserva) => suma + reserva.cantidadPersonas,
      0
    ),
    parcela_con_mas_reservas:
      empatadas.length === 1 ? resumenDestacado(empatadas[0]) : null,
    hay_empate: hayEmpate,
    parcelas_empatadas: hayEmpate ? empatadas.map(resumenDestacado) : [],
    parcelas,
  };
}
