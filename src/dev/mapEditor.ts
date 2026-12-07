import { centreLine } from '../core/roadLine';
import { CONTENT } from '../content';
import type { MapDef, PropKind } from '../content/schemas';
import { MapDraft } from './mapDraft';

/** Screen pixels per map tile, and per metre in the tile view. */
const CELL = 48;
const TILE_SCALE = 12;
const PROP_KINDS: PropKind[] = [
  'house',
  'shop',
  'barn',
  'clinic',
  'car',
  'crate',
  'barrel',
  'trash',
  'fence',
  'lamp-post',
  'slab',
  'sandbags',
  'tent',
  'picnic-table',
  'fire-pit',
  'hay-bale',
  'gas-canopy',
  'road-sign',
  'relay-mast',
  'transformer',
  'water-tower',
  'woodpile',
  'rain-tank',
  'pine',
  'broadleaf',
  'rock',
  'bush',
];

/** A steady colour per kit, so painted tiles read at a glance. */
function kitColour(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 45% 62%)`;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, css: string, text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.style.cssText = css;
  e.textContent = text;
  return e;
};

/**
 * The dev map editor (B31, `?editor=1`; BUILD_PLAN §5.5): the map's grid, coloured by kit, with its
 * roads, water, landmarks and danger rings. Paint a kit onto cells (click or drag); right-click a
 * cell to open its kit's template and place props (click to add the chosen kind, drag to move, R to
 * turn, Delete to remove). Export saves the map file to drop over `src/content/maps/`.
 */
export function startMapEditor(mapId = CONTENT.balance.world.map): void {
  const draft = new MapDraft(CONTENT.maps.get(mapId));
  const d = draft.def;
  let kit = d.kits[0]?.id ?? '';
  let kind: PropKind = 'crate';
  let open: string | null = null;
  let picked = -1;
  let painting = false;

  const root = el(
    'div',
    'position:fixed;inset:0;display:flex;gap:16px;padding:16px;background:#1d2124;color:#e8e3d6;font:13px system-ui;z-index:50',
  );
  root.id = 'map-editor';
  const canvas = el('canvas', 'background:#2a2f33;cursor:crosshair;touch-action:none');
  canvas.width = canvas.height = Math.max(d.cols, d.rows) * CELL;
  const side = el('div', 'display:flex;flex-direction:column;gap:8px;min-width:260px;overflow:auto');
  const title = el('div', 'font-weight:600;font-size:15px');
  const kits = el('div', 'display:flex;flex-wrap:wrap;gap:4px');
  const kinds = el('select', 'padding:4px');
  for (const k of PROP_KINDS) kinds.append(new Option(k, k));
  kinds.value = kind;
  kinds.onchange = () => (kind = kinds.value as PropKind);
  const back = el('button', 'padding:6px', '← Back to the map');
  const exportBtn = el('button', 'padding:6px;background:#E8761C;color:#fff;border:0;border-radius:4px', 'Export map JSON');
  const issues = el('pre', 'white-space:pre-wrap;color:#f0a58a;margin:0');
  const help = el('div', 'opacity:.75;line-height:1.4');
  side.append(title, kits, kinds, back, exportBtn, issues, help);
  root.append(canvas, side);
  document.body.append(root);

  const renderKits = () => {
    kits.replaceChildren(
      ...d.kits.map((k) => {
        const b = el(
          'button',
          `padding:4px 6px;border:2px solid ${k.id === kit ? '#fff' : 'transparent'};background:${kitColour(k.id)};color:#111;border-radius:4px`,
          k.id,
        );
        b.onclick = () => {
          kit = k.id;
          draw();
        };
        return b;
      }),
    );
  };

  const draw = () => {
    renderKits();
    const g = canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (open) drawTile(g, d, open, draft, picked);
    else drawMap(g, d, draft);
    title.textContent = open
      ? `Kit "${open}": ${draft.props(open).length} props`
      : `${d.id}: ${d.cols}×${d.rows} tiles · painting "${kit}"`;
    kinds.style.display = back.style.display = open ? '' : 'none';
    help.textContent = open
      ? 'Click: add the chosen prop · drag: move · R: turn · Delete: remove. Every tile of this kit changes.'
      : 'Click or drag: paint the chosen kit (hand-placed tiles are kept) · right-click: edit that kit’s props.';
    const list = draft.issues();
    issues.textContent = list.length ? list.join('\n') : 'Content checks: OK';
  };

  const cellAt = (e: PointerEvent | MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { col: Math.floor((e.clientX - r.left) / CELL), row: Math.floor((e.clientY - r.top) / CELL) };
  };
  const metreAt = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / TILE_SCALE, z: (e.clientY - r.top) / TILE_SCALE };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (!open) {
      painting = true;
      const { col, row } = cellAt(e);
      if (draft.paint(col, row, kit)) draw();
      return;
    }
    const { x, z } = metreAt(e);
    picked = draft.props(open).findIndex((p) => Math.hypot(p.x - x, p.z - z) < 1.2);
    if (picked < 0) picked = draft.addProp(open, kind, x, z);
    painting = true;
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!painting) return;
    if (!open) {
      const { col, row } = cellAt(e);
      if (draft.kitAt(col, row) !== kit && draft.paint(col, row, kit)) draw();
    } else if (picked >= 0) {
      const { x, z } = metreAt(e);
      draft.moveProp(open, picked, x, z);
      draw();
    }
  });
  window.addEventListener('pointerup', () => (painting = false));
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (open) return;
    const { col, row } = cellAt(e);
    const k = draft.kitAt(col, row);
    if (!k) return;
    open = k;
    picked = -1;
    draw();
  });
  window.addEventListener('keydown', (e) => {
    if (!open || picked < 0) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      draft.removeProp(open, picked);
      picked = -1;
    } else if (e.key === 'r' || e.key === 'R') draft.turnProp(open, picked);
    else return;
    draw();
  });
  back.onclick = () => {
    open = null;
    draw();
  };
  exportBtn.onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([draft.json()], { type: 'application/json' }));
    a.download = `${d.id}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // For the tests: drive the editor without a mouse.
  (window as unknown as { __mapEditor: unknown }).__mapEditor = {
    paint: (col: number, row: number, k: string) => (draft.paint(col, row, k) ? (draw(), true) : false),
    kitAt: (col: number, row: number) => draft.kitAt(col, row),
    json: () => draft.json(),
    issues: () => draft.issues(),
  };
  draw();
  document.body.dataset.ready = 'true';
}

/** The grid coloured by kit, roads, water, landmarks and danger rings. */
function drawMap(g: CanvasRenderingContext2D, d: MapDef, draft: MapDraft): void {
  const px = (x: number) => ((x - d.origin.x) / d.tileSize) * CELL;
  const pz = (z: number) => ((z - d.origin.z) / d.tileSize) * CELL;
  const m = CELL / d.tileSize;
  for (let row = 0; row < d.rows; row++)
    for (let col = 0; col < d.cols; col++) {
      const k = draft.kitAt(col, row) ?? '';
      g.fillStyle = kitColour(k);
      g.fillRect(col * CELL + 1, row * CELL + 1, CELL - 2, CELL - 2);
      g.fillStyle = '#111';
      g.fillText(k.slice(0, 7), col * CELL + 3, row * CELL + 12);
      if (draft.isHand(col, row)) {
        g.strokeStyle = '#fff';
        g.strokeRect(col * CELL + 2, row * CELL + 2, CELL - 4, CELL - 4);
      }
    }
  g.strokeStyle = 'rgba(60,62,66,.85)';
  for (const r of d.roads) {
    g.lineWidth = r.width * m;
    g.beginPath();
    centreLine(r).forEach((p, i) => (i ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
    g.stroke();
  }
  g.strokeStyle = g.fillStyle = 'rgba(70,130,180,.9)';
  for (const river of d.water.rivers) {
    g.lineWidth = Math.max(2, river.width * m);
    g.beginPath();
    river.points.forEach((p, i) => (i ? g.lineTo(px(p.x), pz(p.z)) : g.moveTo(px(p.x), pz(p.z))));
    g.stroke();
  }
  for (const l of d.water.lakes) {
    g.beginPath();
    g.ellipse(px(l.x), pz(l.z), l.rx * m, l.rz * m, (l.rot * Math.PI) / 180, 0, Math.PI * 2);
    g.fill();
  }
  g.lineWidth = 1;
  const home = draft.def.tiles.find((t) => t.id === d.home);
  if (home) {
    const hx = (home.col + 0.5) * CELL,
      hz = (home.row + 0.5) * CELL;
    g.strokeStyle = 'rgba(232,118,28,.8)';
    for (const ring of d.danger) {
      g.beginPath();
      g.arc(hx, hz, ring.r * m, 0, Math.PI * 2);
      g.stroke();
    }
  }
  g.fillStyle = '#c23b32';
  for (const l of d.landmarks) {
    g.beginPath();
    g.arc(px(l.x), pz(l.z), 4, 0, Math.PI * 2);
    g.fill();
  }
}

/** One kit's template at a large scale: its props as labelled boxes, the chosen one outlined. */
function drawTile(g: CanvasRenderingContext2D, d: MapDef, kit: string, draft: MapDraft, picked: number): void {
  const size = d.tileSize * TILE_SCALE;
  g.fillStyle = kitColour(kit);
  g.fillRect(0, 0, size, size);
  g.strokeStyle = 'rgba(0,0,0,.15)';
  for (let v = 0; v <= d.tileSize; v += 4) {
    g.beginPath();
    g.moveTo(v * TILE_SCALE, 0);
    g.lineTo(v * TILE_SCALE, size);
    g.moveTo(0, v * TILE_SCALE);
    g.lineTo(size, v * TILE_SCALE);
    g.stroke();
  }
  draft.props(kit).forEach((p, i) => {
    const w = (typeof p.o.w === 'number' ? p.o.w : 1.2) * TILE_SCALE,
      h = (typeof p.o.d === 'number' ? p.o.d : 1.2) * TILE_SCALE;
    g.save();
    g.translate(p.x * TILE_SCALE, p.z * TILE_SCALE);
    g.rotate(-p.rot);
    g.fillStyle = p.loot ? 'rgba(232,118,28,.85)' : 'rgba(40,40,40,.7)';
    g.fillRect(-w / 2, -h / 2, w, h);
    if (i === picked) {
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.strokeRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4);
    }
    g.restore();
    g.fillStyle = '#fff';
    g.fillText(p.kind, p.x * TILE_SCALE + 4, p.z * TILE_SCALE - 4);
  });
}
