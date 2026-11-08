// Downloads the CC0 Poly Haven materials + HDRI used by the "realistic" mockup (cached, not committed).
// Source: https://polyhaven.com (CC0). Usage: node src/fetch-textures.js
const { execFileSync } = require('child_process');
const fs = require('fs'), path = require('path');
const OUT = path.join(__dirname, 'tex'); fs.mkdirSync(OUT, { recursive: true });
const TEX = ['grass_ground', 'aerial_grass_rock', 'sparse_grass', 'leafy_grass', 'asphalt_02', 'brushed_concrete', 'chipped_concrete', 'brown_planks_05', 'weathered_plank_siding', 'grey_roof_tiles', 'bark_brown_02', 'brown_mud_leaves_01', 'rusty_metal'];
const HDRI = 'kloofendal_48d_partly_cloudy_puresky';
const get = (url, file) => { if (fs.existsSync(file)) return; execFileSync('curl', ['-sSL', '--fail', '--max-time', '120', '-o', file, url]); console.log('got', path.basename(file)); };
for (const id of TEX) {
  const files = JSON.parse(execFileSync('curl', ['-sS', '--max-time', '30', `https://api.polyhaven.com/files/${id}`]).toString());
  const pick = (k) => files[k] && files[k]['1k'] && (files[k]['1k'].jpg || files[k]['1k'].png);
  const maps = { diff: pick('Diffuse'), nor: pick('nor_gl'), rough: pick('Rough') };
  for (const [k, v] of Object.entries(maps)) if (v) get(v.url, path.join(OUT, `${id}_${k}.jpg`));
}
const h = JSON.parse(execFileSync('curl', ['-sS', '--max-time', '30', `https://api.polyhaven.com/files/${HDRI}`]).toString());
get(h.hdri['1k'].hdr.url, path.join(OUT, `${HDRI}_1k.hdr`));
