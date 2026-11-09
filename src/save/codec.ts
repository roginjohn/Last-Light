/**
 * Save bytes (B21): JSON, gzip-compressed with `CompressionStream` where the browser has it (all our
 * targets do; plain JSON otherwise). Decoding tells the two apart by gzip's magic bytes.
 */
const GZIP = [0x1f, 0x8b];

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encode(data: unknown): Promise<Uint8Array> {
  const json = new TextEncoder().encode(JSON.stringify(data));
  return typeof CompressionStream === 'function' ? pipe(json, new CompressionStream('gzip')) : json;
}

/** Bytes back to data. Throws if they aren't a save's JSON (truncated, corrupted, not gzip). */
export async function decode(bytes: Uint8Array): Promise<unknown> {
  const gz = bytes[0] === GZIP[0] && bytes[1] === GZIP[1];
  const raw = gz ? await pipe(bytes, new DecompressionStream('gzip')) : bytes;
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
}
