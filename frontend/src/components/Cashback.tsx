import { useEffect, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { NOMBRE_INICIAL } from '../config/interfaz';
import { traducir, enlaceTransaccion } from '../solana/tx';
import { crearTokenCashback, borrarConfig, guardarConfig, leerConfig, saldoCashback, type ConfigCashback } from '../solana/lealtad';
import { RESERVA_INICIAL, TOKENS_POR_NOCHE_INICIAL } from '../solana/cashback';

const formato = (valor: number) => valor.toLocaleString('es-MX', { maximumFractionDigits: 2 });
const enlaceCuenta = (dir: string) => 'https://explorer.solana.com/address/' + dir + '?cluster=devnet';

export function Cashback() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const dueno = wallet.publicKey?.toBase58() ?? '';
  const [config, setConfig] = useState<ConfigCashback | null>(null);
  const [negocio, setNegocio] = useState(NOMBRE_INICIAL);
  const [simbolo, setSimbolo] = useState('CBK');
  const [mintExistente, setMintExistente] = useState('');
  const [reserva, setReserva] = useState<number | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState('');
  const [firma, setFirma] = useState('');
  const [error, setError] = useState('');
  const [consulta, setConsulta] = useState('');
  const [saldoConsulta, setSaldoConsulta] = useState<number | null>(null);

  useEffect(() => { setConfig(dueno ? leerConfig(dueno) : null); setFirma(''); setError(''); }, [dueno]);
  useEffect(() => {
    setReserva(null);
    if (config && dueno) saldoCashback(connection, config.mint, dueno).then(setReserva).catch((e) => setError(traducir(e)));
  }, [config, dueno, connection, firma]);

  function actualizar(nueva: ConfigCashback | null) {
    if (nueva) guardarConfig(dueno, nueva);
    else borrarConfig(dueno);
    setConfig(nueva);
  }

  async function crear(evento: React.FormEvent) {
    evento.preventDefault(); setOcupado(true); setError(''); setFirma(''); setFase('Preparando token…');
    try {
      const r = await crearTokenCashback(wallet, connection, negocio, simbolo, { onEstado: (e) => setFase(e === 'firma' ? 'Revisa la solicitud en tu wallet…' : 'Esperando confirmación de la red…') });
      actualizar({ mint: r.mint, tokensPorNoche: config?.tokensPorNoche ?? TOKENS_POR_NOCHE_INICIAL });
      setFirma(r.firma);
    } catch (e) { setError(traducir(e)); } finally { setOcupado(false); setFase(''); }
  }

  async function consultar(evento: React.FormEvent) {
    evento.preventDefault(); setSaldoConsulta(null); setError('');
    try { setSaldoConsulta(await saldoCashback(connection, config!.mint, consulta)); } catch (e) { setError(traducir(e)); }
  }

  return <>
    <div className="section-heading"><div><p className="eyebrow">TOKEN-2022 · SPL</p><h2>Cashback del camping</h2></div><span className="tag">Token de recompensa</span></div>
    {!wallet.publicKey ? <section className="panel"><p className="help">Conecta la wallet que es autoridad de tu camping para configurar el cashback.</p></section> :
    <div className="two-columns">
      <section className="panel">
        <div className="panel-heading"><h3>Token de cashback</h3><span className="small-note">Con firma</span></div>
        {!config ? <>
          <form onSubmit={crear}><fieldset disabled={ocupado}>
            <label>Nombre del negocio<input value={negocio} onChange={(e) => setNegocio(e.target.value)} required /></label>
            <label>Símbolo<input value={simbolo} maxLength={10} onChange={(e) => setSimbolo(e.target.value)} required /></label>
            <p className="help">Crea un token Token-2022 con metadata, 2 decimales y una reserva de {formato(RESERVA_INICIAL)} tokens. Tu wallet será la autoridad del mint y su delegado permanente: podrá mover o quemar tokens de cualquier cuenta de este mint, no solo en devoluciones.</p>
            <button className="button primary">{ocupado ? 'Creando…' : 'Crear token y reserva'}</button>
          </fieldset></form>
          <details className="technical-details"><summary>Usar un token que ya creaste</summary>
            <label>Dirección del mint<input value={mintExistente} onChange={(e) => setMintExistente(e.target.value)} spellCheck={false} /></label>
            <button className="button secondary" disabled={!mintExistente.trim()} onClick={() => actualizar({ mint: mintExistente.trim(), tokensPorNoche: TOKENS_POR_NOCHE_INICIAL })}>Usar este token</button>
          </details>
        </> : <>
          <p className="label">Mint</p><a href={enlaceCuenta(config.mint)} target="_blank" rel="noreferrer"><code className="address">{config.mint}</code></a>
          <p className="balance">{reserva === null ? '—' : formato(reserva)} <span>tokens en reserva</span></p>
          <label>Tokens por noche<input type="number" min="0.01" step="0.01" value={config.tokensPorNoche} onChange={(e) => { const p = Number(e.target.value); if (p > 0) actualizar({ ...config, tokensPorNoche: p }); }} /></label>
          <p className="help">Una reserva de 5 noches entrega {formato(5 * config.tokensPorNoche)} tokens al beneficiario. El cálculo se hace en unidades base con 2 decimales y redondeo hacia abajo.</p>
          <button className="text-button" onClick={() => actualizar(null)}>Configurar otro token</button>
        </>}
        {ocupado && <p className="notice information" role="status">{fase}</p>}
        {firma && <p className="notice success" role="status"><strong>Token creado.</strong><br/><a href={enlaceTransaccion(firma)} target="_blank" rel="noreferrer">Ver transacción en Explorer</a></p>}
        {error && <p className="notice error" role="alert">{error}</p>}
      </section>
      <section className="panel">
        <div className="panel-heading"><h3>Saldo de un beneficiario</h3><span className="small-note">Sin firma</span></div>
        <form onSubmit={consultar}><fieldset disabled={!config}>
          <label>Wallet del beneficiario<input value={consulta} onChange={(e) => { setConsulta(e.target.value); setSaldoConsulta(null); }} spellCheck={false} autoComplete="off" required /></label>
          <button className="button">Consultar cashback</button>
        </fieldset></form>
        {saldoConsulta !== null && <p className="public-balance">{formato(saldoConsulta)} <span>tokens</span></p>}
      </section>
    </div>}
    <aside className="explanation"><strong>Reserva y cashback en una sola transacción.</strong><p>Al crear una reserva con wallet de recompensa, la transacción incluye la instrucción de tu camping, la creación idempotente de la ATA y la transferencia desde la reserva. Si una falla, no se aplica ninguna. El programa no exige cashback: dejar el campo vacío conserva el flujo original.</p></aside>
  </>;
}
