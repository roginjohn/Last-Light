import type { Download } from '@playwright/test';

/** A downloaded PNG's size from its header, or null when the bytes aren't a PNG (B54 photo mode). */
export async function pngInfo(d: Download): Promise<{ width: number; height: number; bytes: number } | null> {
  const stream = await d.createReadStream();
  const chunks: Buffer[] = [];
  for await (const c of stream) chunks.push(c as Buffer);
  const b = Buffer.concat(chunks);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (b.length < 24 || sig.some((v, i) => b[i] !== v) || b.toString('ascii', 12, 16) !== 'IHDR') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), bytes: b.length };
}
