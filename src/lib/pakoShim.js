import * as pakoNs from 'pako/dist/pako.js';

const pako = pakoNs.default || pakoNs;

export default pako;
export const inflate = pako.inflate;
export const deflate = pako.deflate;
export const inflateRaw = pako.inflateRaw;
export const deflateRaw = pako.deflateRaw;
