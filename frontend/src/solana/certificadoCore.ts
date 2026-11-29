import { Keypair, PublicKey, type TransactionInstruction } from '@solana/web3.js';
import { createUmi } from '@metaplex-foundation/umi-bundle-defaults';
import { createNoopSigner, generateSigner, publicKey, type KeypairSigner, type TransactionBuilder, type Umi } from '@metaplex-foundation/umi';
import { create, createCollection, fetchAssetsByCollection, mplCore } from '@metaplex-foundation/mpl-core';
import { toWeb3JsInstruction } from '@metaplex-foundation/umi-web3js-adapters';
import { nombreCertificado, type Emitido } from './certificados';

export const crearUmi = (endpoint: string) => createUmi(endpoint).use(mplCore());

export type Construido = { ixs: TransactionInstruction[]; firmante: Keypair; direccion: string };

function aWeb3(builder: TransactionBuilder, cuentaNueva: KeypairSigner): Construido {
  return {
    ixs: builder.getInstructions().map(toWeb3JsInstruction),
    firmante: Keypair.fromSecretKey(cuentaNueva.secretKey),
    direccion: cuentaNueva.publicKey.toString(),
  };
}

export function ixsColeccion(umi: Umi, negocio: PublicKey, nombre: string, uri: string): Construido {
  const autoridad = createNoopSigner(publicKey(negocio.toBase58()));
  const coleccion = generateSigner(umi);
  return aWeb3(createCollection(umi, { collection: coleccion, name: nombre, uri, payer: autoridad, updateAuthority: autoridad.publicKey }), coleccion);
}

export type DatosCertificado = { hito: number; idParcela: number; sector: string; camping: string; negocio: string };

export function ixsCertificado(umi: Umi, negocio: PublicKey, coleccion: string, cliente: PublicKey, datos: DatosCertificado, uri: string): Construido {
  const autoridad = createNoopSigner(publicKey(negocio.toBase58()));
  const asset = generateSigner(umi);
  return aWeb3(create(umi, {
    asset,
    collection: { publicKey: publicKey(coleccion), oracles: [], lifecycleHooks: [] },
    owner: publicKey(cliente.toBase58()),
    authority: autoridad,
    payer: autoridad,
    name: nombreCertificado(datos.hito),
    uri,
    plugins: [
      { type: 'Attributes', attributeList: [
        { key: 'hito', value: String(datos.hito) },
        { key: 'cliente', value: String(datos.idParcela) },
        { key: 'sector', value: datos.sector },
        { key: 'negocio', value: datos.negocio },
        { key: 'camping', value: datos.camping },
      ] },
      { type: 'PermanentFreezeDelegate', frozen: true, authority: { type: 'UpdateAuthority' } },
    ],
  }), asset);
}

export async function leerEmitidos(umi: Umi, coleccion: string): Promise<Emitido[]> {
  const assets = await fetchAssetsByCollection(umi, publicKey(coleccion));
  return assets.map((asset) => {
    const attr: Record<string, string> = Object.fromEntries((asset.attributes?.attributeList ?? []).map((a) => [a.key, a.value]));
    return { direccion: asset.publicKey.toString(), owner: asset.owner.toString(), hito: Number(attr.hito), cliente: Number(attr.cliente), registro: attr.camping ?? '' };
  });
}
