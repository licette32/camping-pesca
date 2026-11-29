import { useEffect, useRef, useState } from 'react';
import { address } from '@solana/kit';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import { NOMBRE_INICIAL } from '../config/interfaz';
import { pdaCamping } from '../solana/pdas';
import { nombreCertificado, type Emitido } from '../solana/certificados';
import { enlaceTransaccion, traducir, type OpcionesEnvio } from '../solana/tx';
import {
  crearArbolPublico,
  crearColeccionCnft,
  guardarConfigCnft,
  leerCertificadosCnft,
  leerConfigCnft,
  validarArbol,
  type ConfigCnft,
} from '../solana/reconocimientosCnft';

const URI_INICIAL = 'https://raw.githubusercontent.com/licette32/camping-pesca/taller-3-core/frontend/public/reconocimientos/metadata.json';

type InfoArbol = { capacidad: number; emitidos: number; publico: boolean; creador: string };

export function CertificadosCnft() {
  const wallet = useWallet();
  const { connection } = useConnection();
  const dueno = wallet.publicKey?.toBase58() ?? '';
  const inicializado = useRef(false);
  const [config, setConfig] = useState<ConfigCnft | null>(() => dueno ? leerConfigCnft(dueno) : null);
  const [arbol, setArbol] = useState(config?.arbol ?? '');
  const [coleccion, setColeccion] = useState(config?.coleccion ?? '');
  const [uri, setUri] = useState(config?.uri ?? URI_INICIAL);
  const [info, setInfo] = useState<InfoArbol | null>(null);
  const [emitidos, setEmitidos] = useState<Emitido[]>([]);
  const [leyendo, setLeyendo] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [fase, setFase] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [firma, setFirma] = useState('');
  const [error, setError] = useState('');
  const [creadas, setCreadas] = useState<{ arbol?: string; coleccion?: string }>({});

  useEffect(() => {
    const c = dueno ? leerConfigCnft(dueno) : null;
    setConfig(c);
    setArbol(c?.arbol ?? '');
    setColeccion(c?.coleccion ?? '');
    setUri(c?.uri ?? URI_INICIAL);
    setInfo(null);
    setEmitidos([]);
    setMensaje('');
    setFirma('');
    setError('');
    setCreadas({});
  }, [dueno]);

  async function actualizar() {
    if (!dueno) throw new Error('Conecta tu wallet para identificar el camping.');
    if (!config?.coleccion) throw new Error('Guarda una colección antes de consultar DAS.');
    setLeyendo(true);
    try {
      const camping = pdaCamping(address(dueno)).toString();
      setEmitidos(await leerCertificadosCnft(config.coleccion, camping));
      setMensaje('Emitidos actualizados con DAS.');
    } finally {
      setLeyendo(false);
    }
  }

  useEffect(() => {
    if (inicializado.current) return;
    inicializado.current = true;
    if (config?.coleccion && dueno) void actualizar().catch((e: unknown) => setError(traducir(e)));
  }, []);

  function guardar(): ConfigCnft {
    if (!dueno) throw new Error('Conecta tu wallet primero.');
    const c = { arbol: arbol.trim(), coleccion: coleccion.trim(), uri: uri.trim() };
    if (!c.arbol || !c.coleccion) throw new Error('Indica la dirección del árbol y de la colección.');
    guardarConfigCnft(dueno, c);
    setConfig(c);
    return c;
  }

  async function ejecutar(accion: (opciones: OpcionesEnvio) => Promise<string>) {
    if (!wallet.publicKey) throw new Error('Conecta tu wallet primero.');
    setOcupado(true);
    setFase('Preparando operacion...');
    setMensaje('');
    setFirma('');
    setError('');
    setCreadas({});
    const opciones: OpcionesEnvio = {
      onEstado: (s) => setFase(s === 'firma' ? 'Revisa la solicitud en tu wallet...' : 'Esperando confirmacion de la red...'),
    };
    try {
      const texto = await accion(opciones);
      setMensaje(texto);
    } catch (e) {
      setError(traducir(e));
    } finally {
      setOcupado(false);
      setFase('');
    }
  }

  async function validar() {
    await ejecutar(async () => {
      if (!arbol.trim()) throw new Error('Indica la dirección del árbol.');
      const r = await validarArbol(arbol, dueno);
      setInfo(r);
      return `Árbol válido: capacidad ${r.capacidad} hojas, ${r.emitidos} emitidos, público ${r.publico ? 'sí' : 'no'}.`;
    });
  }

  async function crearArbol() {
    await ejecutar(async (opciones) => {
      const r = await crearArbolPublico(wallet, connection, opciones);
      setFirma(r.firma);
      setCreadas((c) => ({ ...c, arbol: r.arbol }));
      setArbol(r.arbol);
      setInfo(await validarArbol(r.arbol, dueno));
      const c = { arbol: r.arbol, coleccion: coleccion.trim(), uri: uri.trim() };
      if (c.coleccion) {
        guardarConfigCnft(dueno, c);
        setConfig(c);
      }
      return `Árbol público creado: ${r.arbol}${r.costoSol === null ? '' : '. Costo: ' + r.costoSol.toFixed(4) + ' SOL'}.`;
    });
  }

  async function crearColeccion() {
    await ejecutar(async (opciones) => {
      const r = await crearColeccionCnft(wallet, connection, NOMBRE_INICIAL, uri, opciones);
      setFirma(r.firma);
      setCreadas((c) => ({ ...c, coleccion: r.coleccion }));
      setColeccion(r.coleccion);
      setUri(r.uri);
      const c = { arbol: arbol.trim(), coleccion: r.coleccion, uri: r.uri };
      if (c.arbol) {
        guardarConfigCnft(dueno, c);
        setConfig(c);
      }
      return `Colección creada: ${r.coleccion}.`;
    });
  }

  return <>
    <div className="section-heading"><div><p className="eyebrow">BUBBLEGUM V2 - DAS</p><h2>Reconocimientos como cNFTs</h2></div><span className="tag">Devnet</span></div>
    {!wallet.publicKey && <aside className="notice information"><strong>Conecta tu wallet.</strong><p>La wallet conectada paga y administra el árbol y la colección de demostración.</p></aside>}
    <section className="panel lookup-panel"><div className="panel-heading"><h3>Configuración</h3><span className="small-note">Guardado por wallet</span></div>
      <div className="lookup-fields"><label>Árbol público<input value={arbol} disabled={ocupado} onChange={(e)=>setArbol(e.target.value)} placeholder="Dirección del Merkle tree" spellCheck={false} /></label><button className="button secondary" disabled={ocupado||!arbol.trim()||!dueno} onClick={()=>void validar()}>Validar árbol</button></div>
      <div className="lookup-fields"><label>Colección Bubblegum V2<input value={coleccion} disabled={ocupado} onChange={(e)=>setColeccion(e.target.value)} placeholder="Dirección de la colección Core" spellCheck={false} /></label><button className="button secondary" disabled={ocupado||!dueno} onClick={()=>void crearColeccion()}>Crear colección</button></div>
      <label>URI de metadata<input value={uri} disabled={ocupado} onChange={(e)=>setUri(e.target.value)} spellCheck={false} /></label>
      <div className="registry-actions"><button className="button secondary" disabled={ocupado||!dueno} onClick={()=>{ try { guardar(); setMensaje('Configuración guardada.'); } catch (e) { setError(traducir(e)); } }}>Guardar configuración</button><button className="button secondary" disabled={ocupado||!dueno} onClick={()=>void crearArbol()}>Crear árbol público</button></div>
      <p className="help">El árbol se crea una vez con profundidad 5 y buffer 8 (32 hojas). Es público: comparte su dirección con cuidado porque otra wallet puede usar su capacidad.</p>
      {info && <p className="notice subtle">Capacidad {info.capacidad} · Emitidos {info.emitidos} · Público {info.publico ? 'sí' : 'no'} · Creador <code className="address">{info.creador}</code></p>}
    </section>
    <section className="panel customers-panel"><div className="panel-heading"><h3>Emitidos</h3><span className="small-note">DAS sin polling</span></div>
      <button className="button secondary" disabled={leyendo||!config?.coleccion||!dueno} onClick={()=>void actualizar().catch((e:unknown)=>setError(traducir(e)))}>{leyendo?'Consultando...':'Actualizar'}</button>
      <p className="help">La consulta se hace al abrir esta vista y cuando pulses Actualizar. Si el indexador tarda, espera y vuelve a consultar sin repetir la reserva.</p>
      {emitidos.length===0 ? <p className="empty-line">Sin certificados indexados para esta colección.</p> : <div className="table-wrap"><table><thead><tr><th>hito</th><th>parcela</th><th>propietario</th><th>ID del cNFT</th></tr></thead><tbody>{emitidos.map((e)=><tr key={e.direccion}><td>{nombreCertificado(e.hito)}</td><td>#{e.cliente}</td><td><code className="address">{e.owner.slice(0,4)}...{e.owner.slice(-4)}</code></td><td><code className="address">{e.direccion}</code></td></tr>)}</tbody></table></div>}
    </section>
    {ocupado && <p className="notice information" role="status">{fase}</p>}
    {mensaje && <p className="notice success" role="status">{mensaje}{firma && <><br/><a href={enlaceTransaccion(firma)} target="_blank" rel="noreferrer">Ver transacción en Explorer</a></>}</p>}
    {(creadas.arbol || creadas.coleccion) && <p className="notice subtle">{creadas.arbol && <>Árbol: <code className="address">{creadas.arbol}</code></>}{creadas.arbol && creadas.coleccion && <br/>}{creadas.coleccion && <>Colección: <code className="address">{creadas.coleccion}</code></>}</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </>;
}
