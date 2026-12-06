/**
 * Save bytes (B21): JSON, gzip-compressed with `CompressionStream` where the browser has it (all our
 * targets do; plain JSON otherwise). Decoding tells the two apart by gzip's magic bytes.
 */
const GZIP = [0x1f, 0x8b];
/** The largest save accepted, packed or unpacked: hundreds of times a long game's. */
const MAX_SAVE_BYTES = 16 * 1024 * 1024;

async function pipe(bytes: Uint8Array, stream: GenericTransformStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream as unknown as TransformStream<Uint8Array, Uint8Array>);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export async function encode(data: unknown): Promise<Uint8Array> {
  const json = new TextEncoder().encode(JSON.stringify(data));
  return typeof CompressionStream === 'function' ? pipe(json, new CompressionStream('gzip')) : json;
}

/** Gunzips, giving up past `max` bytes (a tiny file can unpack to gigabytes: a "zip bomb"). */
async function gunzip(bytes: Uint8Array, max: number): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error('too big to be a save');
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.byteLength;
  }
  return out;
}

/**
 * Bytes back to data. Throws if they aren't a save's JSON (truncated, corrupted, not gzip), or if
 * they are, or unpack to, more than `max` bytes (audit: an imported file is untrusted; saves are ~20 kB).
 */
export async function decode(bytes: Uint8Array, max = MAX_SAVE_BYTES): Promise<unknown> {
  if (bytes.byteLength > max) throw new Error('too big to be a save');
  const gz = bytes[0] === GZIP[0] && bytes[1] === GZIP[1];
  const raw = gz ? await gunzip(bytes, max) : bytes;
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
}
