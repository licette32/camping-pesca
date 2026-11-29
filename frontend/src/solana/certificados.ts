export const HITOS = [1, 3, 5];

export type Emitido = { direccion: string; owner: string; hito: number; cliente: number; registro: string };

export const nombreCertificado = (hito: number) => `Reconocimiento ${hito} ${hito === 1 ? 'reserva' : 'reservas'}`;

export const hitoAlcanzado = (reservasActivas: number) => HITOS.some((hito) => hito === reservasActivas) ? reservasActivas : null;

export function hitosPendientes(registro: string, cliente: number, reservasActivas: number, emitidos: Emitido[]) {
  return HITOS.filter((hito) => reservasActivas >= hito && !yaEmitido(registro, cliente, hito, emitidos));
}

export const yaEmitido = (registro: string, cliente: number, hito: number, emitidos: Emitido[]) =>
  emitidos.some((e) => e.registro === registro && e.cliente === cliente && e.hito === hito);

export function uriMetadata(valor: string): string {
  let uri = valor.trim();
  const blob = uri.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
  if (blob) uri = `https://raw.githubusercontent.com/${blob[1]}/${blob[2]}/${blob[3]}`;
  if (!/^https:\/\/\S+$/.test(uri)) throw new Error('La metadata debe ser una URL https pública.');
  if (uri.length > 200) throw new Error('La URL de la metadata es demasiado larga (máximo 200 caracteres).');
  return uri;
}
