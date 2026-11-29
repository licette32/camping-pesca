import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { Transaction } from '@solana/web3.js';
import {
  CAMPING_PESCA_PROGRAM_ADDRESS,
  CREAR_RESERVA_DISCRIMINATOR,
  getCrearReservaInstructionDataDecoder,
} from '../../clients/js/src/generated';
import { comprobarPrograma } from '../solana/seguridad';
import { enlaceTransaccion, traducir } from '../solana/tx';

type Ficha = { title: string; description: string; label: string; icon: string };
type Preparada = {
  type: string;
  transaction: string;
  message?: string;
  parcela?: string;
  parcelaId?: string;
  idReserva?: string;
};
const ruta = '/api/actions/reserva-rapida';

function rutaDeLaAction() {
  const pedida = new URLSearchParams(window.location.search).get('action');
  const propia = 'solana-action:' + new URL(ruta, window.location.origin).href;
  if (pedida !== null && pedida !== propia)
    throw Error('Esta página solo admite la Action de reserva rápida del camping.');
  return ruta;
}

export function ReservaRapida() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const [ficha, setFicha] = useState<Ficha>();
  const [mensaje, setMensaje] = useState('');
  const [firma, setFirma] = useState('');
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let activa = true;
    async function cargar() {
      try {
        const res = await fetch(rutaDeLaAction());
        if (!res.ok) throw Error('No se pudo cargar la tarjeta. Revisa la terminal del servicio.');
        const datos: Ficha = await res.json();
        if (activa) setFicha(datos);
      } catch (error) {
        if (activa) setMensaje(traducir(error));
      }
    }
    void cargar();
    return () => {
      activa = false;
    };
  }, []);

  async function reservar() {
    const publicKey = wallet.publicKey;
    if (!publicKey || ocupado) return;
    setOcupado(true);
    setMensaje('Preparando la reserva…');
    setFirma('');
    try {
      await comprobarPrograma(connection);
      const res = await fetch(rutaDeLaAction(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account: publicKey.toBase58() }),
      });
      const datos: Preparada = await res.json();
      if (!res.ok) throw Error(datos.message || 'El servidor no pudo preparar la reserva.');
      if (datos.type !== 'transaction' || !datos.parcela)
        throw Error('La Action no devolvió una transacción.');

      const tx = Transaction.from(Buffer.from(datos.transaction, 'base64'));
      const [ix] = tx.instructions;
      if (
        !tx.feePayer?.equals(publicKey) ||
        tx.instructions.length !== 1 ||
        ix.programId.toBase58() !== CAMPING_PESCA_PROGRAM_ADDRESS ||
        ix.keys[1]?.pubkey.toBase58() !== datos.parcela ||
        !ix.keys[3]?.pubkey.equals(publicKey) ||
        !ix.data.subarray(0, 8).equals(Buffer.from(CREAR_RESERVA_DISCRIMINATOR))
      )
        throw Error('La transacción no corresponde a la reserva rápida.');

      const reserva = getCrearReservaInstructionDataDecoder().decode(ix.data);
      const detalle = `Parcela #${datos.parcelaId ?? '?'}, reserva #${datos.idReserva ?? '?'}: ${reserva.cantidadPersonas} personas, ${reserva.noches} noches.`;
      if (!window.confirm(detalle + ' ¿Revisar en Solflare?')) {
        setMensaje('Cancelada antes de pedir la firma.');
        return;
      }

      const recibo = await wallet.sendTransaction(tx, connection, {
        preflightCommitment: 'confirmed',
      });
      setFirma(recibo);
      setMensaje('Enviada. Esperando confirmación…');
      for (let intento = 0; intento < 24; intento++) {
        let estado;
        try {
          const respuesta = await connection.getSignatureStatuses([recibo]);
          estado = respuesta.value[0];
        } catch {
          break;
        }
        if (estado?.err) throw Error('La operación falló en la red. Revisa la firma en Explorer.');
        if (
          estado?.confirmationStatus === 'confirmed' ||
          estado?.confirmationStatus === 'finalized'
        ) {
          setMensaje('Reserva confirmada. Vuelve al camping y consulta de nuevo el contador.');
          return;
        }
        await new Promise((resolver) => setTimeout(resolver, 1250));
      }
      setMensaje('Confirmación pendiente. Consulta la firma en Explorer antes de reintentar.');
    } catch (error) {
      setMensaje(traducir(error));
    } finally {
      setOcupado(false);
    }
  }

  return (
    <main className="panel" style={{ maxWidth: 600, margin: '5vh auto', padding: 32 }}>
      <p>TALLER 5 · SOLANA DEVNET</p>
      {ficha && (
        <>
          <img src={ficha.icon} width={56} height={56} alt="Reserva rápida" />
          <h1>{ficha.title}</h1>
          <p>{ficha.description}</p>
        </>
      )}
      <WalletMultiButton />
      <p>
        <button
          className="button"
          disabled={!ficha || !wallet.publicKey || ocupado}
          onClick={reservar}
        >
          {ficha?.label ?? 'Cargando…'}
        </button>
      </p>
      <p role="status">{mensaje}</p>
      {firma && (
        <p>
          <a href={enlaceTransaccion(firma)} target="_blank" rel="noreferrer">
            Ver transacción en Explorer
          </a>
        </p>
      )}
      <a href="/">Volver al camping</a>
    </main>
  );
}
