// ضغط الشبكة (gzip + base64) وتقسيمها لوثائق Firestore (كل وثيقة < 1MB). شغال في المتصفح و node 18+.
const toB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = (b) => { const s = atob(b); const u8 = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i); return u8; };
const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
export const supportsPack = () => typeof CompressionStream !== 'undefined' && typeof DecompressionStream !== 'undefined';
export const CHUNK_CHARS = 600000;
export const packNetwork = async (obj, chunkChars = CHUNK_CHARS) => {
  const gz = await pipe(new TextEncoder().encode(JSON.stringify(obj)), new CompressionStream('gzip'));
  const b64 = toB64(gz); const chunks = [];
  for (let i = 0; i < b64.length; i += chunkChars) chunks.push(b64.slice(i, i + chunkChars));
  return { chunks, bytes: gz.length };
};
export const unpackNetwork = async (chunks) => JSON.parse(new TextDecoder().decode(await pipe(fromB64(chunks.join('')), new DecompressionStream('gzip'))));
