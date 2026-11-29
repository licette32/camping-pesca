import test from 'node:test';
import assert from 'node:assert/strict';
import { HITOS, hitoAlcanzado, hitosPendientes, nombreCertificado, uriMetadata, yaEmitido, type Emitido } from '../src/solana/certificados';

const registro = 'HQueE7eetmJPb8dgvZzA3F7pGbxPwRYXfEScCbKhu38W';
const emitidos: Emitido[] = [
  { direccion: 'asset1', owner: 'pescador1', hito: 1, cliente: 4, registro },
];

test('hitos exactos y nombres', () => {
  assert.deepEqual(HITOS, [1, 3, 5]);
  assert.equal(hitoAlcanzado(1), 1);
  assert.equal(hitoAlcanzado(2), null);
  assert.equal(hitoAlcanzado(3), 3);
  assert.equal(hitoAlcanzado(5), 5);
  assert.equal(hitoAlcanzado(6), null);
  assert.equal(nombreCertificado(1), 'Reconocimiento 1 reserva');
  assert.equal(nombreCertificado(3), 'Reconocimiento 3 reservas');
});

test('duplicados comparan registro, parcela e hito', () => {
  assert.equal(yaEmitido(registro, 4, 1, emitidos), true);
  assert.equal(yaEmitido(registro, 2, 1, emitidos), false);
  assert.equal(yaEmitido('otro', 4, 1, emitidos), false);
  assert.deepEqual(hitosPendientes(registro, 4, 3, emitidos), [3]);
  assert.deepEqual(hitosPendientes(registro, 2, 2, emitidos), [1]);
  assert.deepEqual(hitosPendientes(registro, 4, 5, [...emitidos, { direccion: 'asset2', owner: 'pescador1', hito: 3, cliente: 4, registro }]), [5]);
});

test('uriMetadata convierte blob y valida https/longitud', () => {
  assert.equal(
    uriMetadata('https://github.com/licette32/camping-pesca/blob/taller-3-core/frontend/public/reconocimientos/metadata.json'),
    'https://raw.githubusercontent.com/licette32/camping-pesca/taller-3-core/frontend/public/reconocimientos/metadata.json',
  );
  assert.throws(() => uriMetadata('http://ejemplo.com/metadata.json'), /https/);
  assert.throws(() => uriMetadata('https://ejemplo.com/' + 'a'.repeat(200)), /larga/);
});
