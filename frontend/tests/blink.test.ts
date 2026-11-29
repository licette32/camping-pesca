import test from 'node:test';
import assert from 'node:assert/strict';
import { PublicKey, Transaction } from '@solana/web3.js';
import {
  CAMPING_PESCA_PROGRAM_ADDRESS,
  getCrearReservaInstructionDataDecoder,
} from '../clients/js/src/generated';
import { instruccion, metadata, preparar, Problema, type Config } from '../taller-blinks/action';

const owned = (n: number) => new PublicKey(new Uint8Array(32).fill(n));
const c: Config = {
  owner: owned(8),
  pescador: owned(7),
  parcelaId: 2n,
  sector: 'Muelle Sur',
  cantidadPersonas: 2,
  noches: 2,
  origen: 'http://localhost:5173',
};

test('la tarjeta describe la misma reserva que la instrucción', () => {
  const { direcciones, ix } = instruccion(c, 3n);
  const tx = new Transaction({
    feePayer: c.pescador,
    recentBlockhash: owned(5).toBase58(),
  }).add(ix);
  const leida = Transaction.from(
    tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
  );
  assert.equal(leida.instructions.length, 1);
  assert.equal(leida.signature, null);
  assert.ok(leida.feePayer?.equals(c.pescador));
  const [i] = leida.instructions;
  assert.equal(i.programId.toBase58(), CAMPING_PESCA_PROGRAM_ADDRESS);
  assert.deepEqual(
    i.keys.map((k) => k.pubkey.toBase58()),
    [
      direcciones.camping,
      direcciones.parcela,
      direcciones.reserva,
      c.pescador.toBase58(),
      '11111111111111111111111111111111',
    ],
  );
  assert.equal(i.keys.filter((k) => k.isSigner).length, 1);
  const datos = getCrearReservaInstructionDataDecoder().decode(i.data);
  assert.equal(datos.cantidadPersonas, 2);
  assert.equal(datos.noches, 2);
  assert.ok(metadata(c).description.includes('2 personas'));
  assert.ok(metadata(c).description.includes('2 noches'));
});

test('el POST rechaza account inválida y wallet ajena sin RPC', async () => {
  for (const [cuenta, status] of [
    ['no-es-una-direccion', 400],
    [owned(9).toBase58(), 403],
  ] as const) {
    await assert.rejects(
      preparar(c, cuenta, {} as never),
      (e: unknown) => e instanceof Problema && e.status === status,
    );
  }
});
