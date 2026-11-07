/* Last Light — mockup helper.
 * Tiny isometric (2:1) SVG toolkit used only to draw the pre-production mockups.
 * Flat-shaded low-poly look: top = base colour, left face lighter, right face darker.
 * This is NOT game code.
 */
const C = {
  page: '#F7F5F0', tile: '#EFEBE3', card: '#FFFFFF',
  text: '#26302A', muted: '#4A524C', muted2: '#5B635D',
  orange: '#E8761C', scarf: '#F28C28', orangeD: '#D9731A',
  grass: '#9BC26E', grass2: '#8DB563', grass3: '#A5CA78', grassEdge: '#6E9A4A',
  pine: ['#7BA857', '#6E9A4A', '#5A8441', '#4E7838'],
  dirt: '#A86F3E', dirtD: '#85552E',
  wood: '#C48A55', wood2: '#B57A47', wood3: '#8E5A30', wood4: '#7E5430',
  roof: '#6F8F5E', roofD: '#5A7A4C',
  concrete: '#EFEBE3', concrete2: '#D6D1C6', concrete3: '#ABA598',
  water: '#6FA8CF', water2: '#86B9DA', sand: '#E3CFA0',
  lamp: '#F7D46A', night: '#1E2A4A', nightSky: '#2B3550', nightSky2: '#34425E',
  cap: '#6E9A55', jacket: '#82935A', jacketD: '#66763F', pants: '#556578', skin: '#F2CDA6', skinD: '#DDB088',
  zskin: '#B2C49A', zskinD: '#8EA176',
  red: '#D9534F', blue: '#5B8DB8', snow: '#F4F6F8', snow2: '#DDE4EA', ice: '#BFD8E8',
  desert: '#E6C98F', desert2: '#D8B575', mesa: '#C98A55', swamp: '#7E9A5C', swampWater: '#6E8C6A',
  asphalt: '#7D8288', asphalt2: '#6A6F75', rust: '#B0643A',
};

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = f < 0 ? 0 : 255, p = Math.abs(f);
  r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

class Scene {
  constructor(u = 20, ox = 0, oy = 0, zk = 1.15) { this.u = u; this.ox = ox; this.oy = oy; this.zk = zk; this.items = []; this.n = 0; }
  P(x, y, z = 0) { return [this.ox + (x - y) * this.u, this.oy + (x + y) * this.u / 2 - z * this.u * this.zk]; }
  pts(arr) { return arr.map(p => this.P(...p).map(v => v.toFixed(1)).join(',')).join(' '); }
  add(depth, svg) { this.items.push({ depth, svg, i: this.n++ }); return this; }
  render() { return this.items.sort((a, b) => a.depth - b.depth || a.i - b.i).map(i => i.svg).join(''); }

  poly(arr, fill, extra = '') { return `<polygon points="${this.pts(arr)}" fill="${fill}" ${extra}/>`; }

  // ---------- primitives ----------
  boxSvg(x, y, z, w, d, h, col, o = {}) {
    const top = o.top || col, l = o.l || shade(col, -0.08), r = o.r || shade(col, -0.24);
    let s = '';
    s += this.poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], l);
    s += this.poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], r);
    if (!o.noTop) s += this.poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], top);
    return s;
  }
  box(x, y, z, w, d, h, col, o = {}) {
    return this.add(o.depth ?? (x + w / 2 + y + d / 2 + z * 0.01), this.boxSvg(x, y, z, w, d, h, col, o));
  }
  flat(arr, z, fill, depth = -500, extra = '') { return this.add(depth, this.poly(arr.map(p => [p[0], p[1], z]), fill, extra)); }
  ellipse(x, y, z, r, fill, depth = -400, extra = '') {
    const [cx, cy] = this.P(x, y, z);
    return this.add(depth, `<ellipse cx="${cx}" cy="${cy}" rx="${r * this.u * 1.0}" ry="${r * this.u * 0.5}" fill="${fill}" ${extra}/>`);
  }
  // Extruded polygon (islands, lakes, plateaus). pts: [[x,y],...]
  extrude(pts, z0, z1, top, sideL, sideR, depth = -1000, o = {}) {
    let s = '';
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const sides = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      let nx = b[1] - a[1], ny = -(b[0] - a[0]);
      const mx = (a[0] + b[0]) / 2 - cx, my = (a[1] + b[1]) / 2 - cy;
      if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
      if (nx + ny <= 0.0001) continue;
      sides.push({ a, b, nx, ny, k: a[0] + a[1] + b[0] + b[1] });
    }
    sides.sort((p, q) => p.k - q.k);
    for (const sd of sides) {
      const c = Math.abs(sd.ny) >= Math.abs(sd.nx) ? sideL : sideR;
      s += this.poly([[sd.a[0], sd.a[1], z0], [sd.b[0], sd.b[1], z0], [sd.b[0], sd.b[1], z1], [sd.a[0], sd.a[1], z1]], c);
      if (o.edge) {
        const e = o.edgeH || 0.35;
        s += this.poly([[sd.a[0], sd.a[1], z1 - e], [sd.b[0], sd.b[1], z1 - e], [sd.b[0], sd.b[1], z1], [sd.a[0], sd.a[1], z1]], o.edge);
      }
    }
    s += this.poly(pts.map(p => [p[0], p[1], z1]), top);
    return this.add(depth, s);
  }
  island(x, y, w, d, dep = 2.2, o = {}) {
    const top = o.top || C.grass, l = o.l || C.dirt, r = o.r || C.dirtD;
    const pts = o.pts || [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];
    return this.extrude(pts, -dep, 0, top, l, r, o.depth ?? -1000, { edge: o.edge ?? C.grassEdge, edgeH: o.edgeH ?? 0.3 });
  }

  // ---------- props ----------
  pine(x, y, s = 1, o = {}) {
    const [bx, by] = this.P(x, y, 0), u = this.u * s;
    const cl = o.l || C.pine[0], cr = o.r || C.pine[2], cl2 = o.l2 || C.pine[1], cr2 = o.r2 || C.pine[3];
    let g = `<rect x="${bx - u * 0.12}" y="${by - u * 0.9}" width="${u * 0.24}" height="${u * 0.9}" fill="${C.wood3}"/>`;
    const tier = (baseY, w, h, a, b) => {
      g += `<polygon points="${bx - w},${baseY} ${bx},${baseY + w * 0.28} ${bx},${baseY - h}" fill="${a}"/>`;
      g += `<polygon points="${bx},${baseY + w * 0.28} ${bx + w},${baseY} ${bx},${baseY - h}" fill="${b}"/>`;
    };
    tier(by - u * 0.7, u * 0.85, u * 1.7, cl2, cr2);
    tier(by - u * 1.6, u * 0.65, u * 1.5, cl, cr);
    return this.add(o.depth ?? x + y + 0.2, g);
  }
  deadTree(x, y, s = 1) {
    const [bx, by] = this.P(x, y, 0), u = this.u * s;
    const g = `<g stroke="${C.wood4}" stroke-linecap="round" fill="none"><path d="M${bx},${by} L${bx},${by - u * 2.2}" stroke-width="${u * 0.22}"/><path d="M${bx},${by - u * 1.3} L${bx - u * 0.7},${by - u * 2.1}" stroke-width="${u * 0.14}"/><path d="M${bx},${by - u * 1.7} L${bx + u * 0.6},${by - u * 2.5}" stroke-width="${u * 0.12}"/></g>`;
    return this.add(x + y + 0.2, g);
  }
  cactus(x, y, s = 1) {
    this.box(x - 0.15 * s, y - 0.15 * s, 0, 0.3 * s, 0.3 * s, 1.6 * s, '#7FA35A');
    this.box(x + 0.15 * s, y - 0.1 * s, 0.6 * s, 0.35 * s, 0.2 * s, 0.2 * s, '#7FA35A', { depth: x + y + 0.3 });
    return this.box(x + 0.4 * s, y - 0.1 * s, 0.6 * s, 0.2 * s, 0.2 * s, 0.7 * s, '#7FA35A', { depth: x + y + 0.35 });
  }
  rock(x, y, s = 1, col = '#B9B6AE') {
    const [bx, by] = this.P(x, y, 0), u = this.u * s;
    const g = `<polygon points="${bx - u * 0.55},${by} ${bx - u * 0.25},${by - u * 0.55} ${bx + u * 0.05},${by - u * 0.6} ${bx + u * 0.05},${by + u * 0.12}" fill="${col}"/><polygon points="${bx + u * 0.05},${by - u * 0.6} ${bx + u * 0.5},${by - u * 0.1} ${bx + u * 0.45},${by + 0.02 * u} ${bx + u * 0.05},${by + u * 0.12}" fill="${shade(col, -0.25)}"/>`;
    return this.add(x + y, g);
  }
  crate(x, y, z = 0, s = 0.8) {
    this.box(x, y, z, s, s, s * 0.8, C.wood, { top: shade(C.wood, 0.08) });
    const [a, b] = [this.P(x, y + s, z + s * 0.4), this.P(x + s, y + s, z + s * 0.4)];
    return this.add(x + y + s + z * 0.01 + 0.01, `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${C.wood3}" stroke-width="1.2"/>`);
  }
  barrel(x, y, col = '#B0643A') {
    this.box(x, y, 0, 0.6, 0.6, 0.9, col);
    return this;
  }
  lamp(x, y, h = 3.2, on = false) {
    this.box(x - 0.08, y - 0.08, 0, 0.16, 0.16, h, '#4A4A48', { depth: x + y + 0.1 });
    this.box(x - 0.3, y - 0.3, h, 0.6, 0.6, 0.35, '#3C3C3A', { depth: x + y + 0.11 });
    if (on) { const [lx, ly] = this.P(x, y, h); this.add(x + y + 0.12, `<circle cx="${lx}" cy="${ly}" r="${this.u * 0.8}" fill="${C.lamp}" opacity=".35"/><circle cx="${lx}" cy="${ly + 2}" r="${this.u * 0.22}" fill="${C.lamp}"/>`); }
    return this;
  }
  lightCone(x, y, h, tx, ty, r, depth = 900, op = 0.28) {
    const [lx, ly] = this.P(x, y, h), [cx, cy] = this.P(tx, ty, 0), rx = r * this.u, ry = r * this.u / 2;
    return this.add(depth, `<g opacity="${op}"><polygon points="${lx},${ly} ${cx - rx},${cy} ${cx + rx},${cy}" fill="${C.lamp}"/><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${C.lamp}"/></g>`);
  }
  wall(x, y, len, axis = 'x', o = {}) {
    const t = o.t || 0.45, h = o.h || 1.6, col = o.col || C.concrete;
    const st = { top: o.top || '#FBFAF7', l: o.l || C.concrete2, r: o.r || C.concrete3 };
    if (axis === 'x') return this.box(x, y, 0, len, t, h, col, { ...st, depth: o.depth ?? x + len / 2 + y + 0.3 });
    return this.box(x, y, 0, t, len, h, col, { ...st, depth: o.depth ?? x + y + len / 2 + 0.3 });
  }
  fence(x, y, len, axis = 'x') {
    for (let i = 0; i <= len; i += 1) {
      const px = axis === 'x' ? x + i : x, py = axis === 'x' ? y : y + i;
      this.box(px, py, 0, 0.15, 0.15, 1, C.wood3, { depth: px + py + 0.2 });
    }
    if (axis === 'x') { this.box(x, y, 0.55, len, 0.08, 0.15, C.wood2, { depth: x + y + len / 2 + 0.25 }); }
    else { this.box(x, y, 0.55, 0.08, len, 0.15, C.wood2, { depth: x + y + len / 2 + 0.25 }); }
    return this;
  }
  // gable roof along x axis, sitting on z, over footprint
  roofX(x, y, z, w, d, rh, col = C.roof, o = {}) {
    const ov = o.ov ?? 0.25, X0 = x - ov, X1 = x + w + ov, Y0 = y - ov, Y1 = y + d + ov, ym = y + d / 2, zt = z + rh;
    let s = '';
    s += this.poly([[X0, Y0, z], [X1, Y0, z], [X1, ym, zt], [X0, ym, zt]], shade(col, 0.1));
    s += this.poly([[x + w, y, z], [x + w, y + d, z], [x + w, ym, zt]], o.gable || shade(C.wood, -0.25));
    s += this.poly([[X0, Y1, z], [X1, Y1, z], [X1, ym, zt], [X0, ym, zt]], col);
    s += this.poly([[X1, Y0, z], [X1, Y1, z], [X1, Y1, z - 0.12], [X1, Y0, z - 0.12]], shade(col, -0.3));
    return this.add(o.depth ?? x + w / 2 + y + d / 2 + z * 0.01 + 0.02, s);
  }
  // gable roof along y axis
  roofY(x, y, z, w, d, rh, col = C.roof, o = {}) {
    const ov = o.ov ?? 0.25, X0 = x - ov, X1 = x + w + ov, Y0 = y - ov, Y1 = y + d + ov, xm = x + w / 2, zt = z + rh;
    let s = '';
    s += this.poly([[X0, Y0, z], [X0, Y1, z], [xm, Y1, zt], [xm, Y0, zt]], shade(col, 0.1));
    s += this.poly([[x, y + d, z], [x + w, y + d, z], [xm, y + d, zt]], o.gable || shade(C.wood, -0.05));
    s += this.poly([[X1, Y0, z], [X1, Y1, z], [xm, Y1, zt], [xm, Y0, zt]], shade(col, -0.2));
    return this.add(o.depth ?? x + w / 2 + y + d / 2 + z * 0.01 + 0.02, s);
  }
  pyramid(x, y, z, w, d, rh, col = C.roof, o = {}) {
    const ov = o.ov ?? 0.2, X0 = x - ov, X1 = x + w + ov, Y0 = y - ov, Y1 = y + d + ov, ap = [x + w / 2, y + d / 2, z + rh];
    let s = this.poly([[X0, Y1, z], [X1, Y1, z], ap], col) + this.poly([[X1, Y0, z], [X1, Y1, z], ap], shade(col, -0.22));
    return this.add(o.depth ?? x + w / 2 + y + d / 2 + z * 0.01 + 0.02, s);
  }
  // rectangle drawn on the left (y = yp) face
  faceL(x0, x1, z0, z1, yp, fill, depth) { return this.add(depth ?? x1 + yp + 0.05, this.poly([[x0, yp, z0], [x1, yp, z0], [x1, yp, z1], [x0, yp, z1]], fill)); }
  // rectangle drawn on the right (x = xp) face
  faceR(y0, y1, z0, z1, xp, fill, depth) { return this.add(depth ?? xp + y1 + 0.05, this.poly([[xp, y0, z0], [xp, y1, z0], [xp, y1, z1], [xp, y0, z1]], fill)); }

  cabin(x, y, w, d, h, o = {}) {
    const dep = x + w / 2 + y + d / 2;
    this.box(x, y, 0, w, d, h, o.wall || C.wood, { l: o.wallL || C.wood2, r: o.wallR || C.wood3, depth: dep });
    if (o.door !== false) this.faceL(x + w * 0.4, x + w * 0.4 + 0.8, 0, 1.6, y + d, C.wood4, dep + 0.01);
    const win = o.lit ? C.lamp : '#E9D9A6';
    (o.windows || [x + 0.6]).forEach(wx => this.faceL(wx, wx + 0.7, 1.0, 1.6, y + d, win, dep + 0.01));
    (o.windowsR || [y + d * 0.35]).forEach(wy => this.faceR(wy, wy + 0.7, 1.0, 1.6, x + w, o.lit ? C.lamp : '#D8C68E', dep + 0.01));
    if (o.ruined) {
      this.roofX(x, y, h, w, d, o.rh || 1.4, o.roof || '#8C8A7E', { depth: dep + 0.02 });
      const [hx, hy] = this.P(x + w * 0.55, y + d * 0.7, h + 0.7);
      this.add(dep + 0.03, `<polygon points="${hx - 8},${hy - 6} ${hx + 10},${hy - 2} ${hx + 2},${hy + 9}" fill="#3B3A35"/>`);
    } else if (o.roofAxis === 'y') this.roofY(x, y, h, w, d, o.rh || 1.4, o.roof || C.roof, { depth: dep + 0.02 });
    else this.roofX(x, y, h, w, d, o.rh || 1.4, o.roof || C.roof, { depth: dep + 0.02 });
    return this;
  }
  tower(x, y, s = 1, roof = C.roof) {
    const leg = 0.18, w = 1.6 * s, h = 3.2 * s, dep = x + y + w;
    [[0, 0], [w - leg, 0], [0, w - leg], [w - leg, w - leg]].forEach(([dx, dy]) => this.box(x + dx, y + dy, 0, leg, leg, h, C.wood3, { depth: dep - 0.1 }));
    const [a, b] = [this.P(x, y + w, 0.2), this.P(x + w, y + w, h - 0.2)], [c2, d2] = [this.P(x + w, y + w, 0.2), this.P(x, y + w, h - 0.2)];
    this.add(dep - 0.05, `<g stroke="${C.wood3}" stroke-width="2"><line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><line x1="${c2[0]}" y1="${c2[1]}" x2="${d2[0]}" y2="${d2[1]}"/></g>`);
    this.box(x - 0.15, y - 0.15, h, w + 0.3, w + 0.3, 0.9 * s, C.wood2, { depth: dep });
    this.pyramid(x - 0.15, y - 0.15, h + 1.3 * s, w + 0.3, w + 0.3, 0.9 * s, roof, { depth: dep + 0.05 });
    [[0, 0], [w, 0], [0, w], [w, w]].forEach(([dx, dy]) => this.box(x - 0.15 + dx * 1.0, y - 0.15 + dy, h + 0.9 * s, 0.12, 0.12, 0.4 * s, C.wood3, { depth: dep + 0.01 }));
    return this;
  }
  radioMast(x, y, h = 7, col = '#9AA0A6', beacon = C.orange) {
    const [b1, b2, b3] = [this.P(x - 0.7, y + 0.7, 0), this.P(x + 0.7, y + 0.7, 0), this.P(x, y, h)];
    const [b4] = [this.P(x + 0.7, y - 0.7, 0)];
    let g = `<g stroke="${col}" stroke-width="2" fill="none"><path d="M${b1} L${b3} L${b2}"/><path d="M${b4} L${b3}"/>`;
    for (let i = 1; i < 5; i++) { const t = i / 5; const p1 = [b1[0] + (b3[0] - b1[0]) * t, b1[1] + (b3[1] - b1[1]) * t], p2 = [b2[0] + (b3[0] - b2[0]) * t, b2[1] + (b3[1] - b2[1]) * t]; g += `<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}"/>`; }
    g += `</g><circle cx="${b3[0]}" cy="${b3[1] - 3}" r="4" fill="${beacon}"/>`;
    return this.add(x + y + 0.5, g);
  }
  car(x, y, col = '#8C9BA8', axis = 'x', o = {}) {
    const L = 2.6, W = 1.3;
    if (axis === 'x') {
      this.box(x, y, 0.2, L, W, 0.6, col, { depth: x + y + 1.5 });
      this.box(x + 0.7, y + 0.1, 0.8, 1.3, W - 0.2, 0.55, shade(col, 0.1), { depth: x + y + 1.6, l: '#5F7381', r: '#4C5D69' });
    } else {
      this.box(x, y, 0.2, W, L, 0.6, col, { depth: x + y + 1.5 });
      this.box(x + 0.1, y + 0.7, 0.8, W - 0.2, 1.3, 0.55, shade(col, 0.1), { depth: x + y + 1.6, l: '#5F7381', r: '#4C5D69' });
    }
    if (o.glow) { const [gx, gy] = this.P(x + 1.3, y + 0.65, 1.2); this.add(x + y + 1.7, `<circle cx="${gx}" cy="${gy}" r="22" fill="none" stroke="${C.orange}" stroke-width="2.5" stroke-dasharray="5 4"/>`); }
    return this;
  }

  // ---------- characters ----------
  // kind: rook | walker | runner | brute | crawler | screamer | bloater | survivor
  figure(x, y, kind = 'rook', o = {}) {
    const k = o.s || (kind === 'brute' ? 1.45 : kind === 'bloater' ? 1.25 : 1), f = o.facing || 'x';
    const sub = new Scene(this.u, this.ox, this.oy, this.zk);
    const Z = kind === 'zombie' ? 'walker' : kind;
    const isZ = Z !== 'rook' && Z !== 'survivor';
    const shirt = o.shirt || { rook: C.jacket, walker: '#7D6A8E', runner: '#5E7A93', brute: '#9A4B45', crawler: '#7A6550', screamer: '#8A8F5B', bloater: '#6F7B5C', survivor: '#9C7B5B' }[Z];
    const pants = o.pants || (isZ ? '#4C4A55' : C.pants);
    const skin = isZ ? C.zskin : C.skin;
    const lw = 0.22 * k, tw = 0.6 * k, td = 0.36 * k, lh = 0.75 * k, th = (Z === 'bloater' ? 0.9 : 0.75) * k, hs = 0.38 * k;
    const tx = x - tw / 2, ty = y - td / 2;
    if (Z === 'crawler') {
      sub.box(x - 0.6, y - 0.2, 0, 1.2, 0.45, 0.35, shirt);
      sub.box(x + 0.5, y - 0.18, 0.05, 0.38, 0.38, 0.38, skin);
      sub.box(x + 0.85, y - 0.25, 0, 0.3, 0.12, 0.12, skin); sub.box(x + 0.85, y + 0.1, 0, 0.3, 0.12, 0.12, skin);
    } else {
      sub.box(tx + 0.03, ty + 0.05, 0, lw, lw, lh, pants, { depth: x + y - 0.1 });
      sub.box(tx + tw - lw - 0.03, ty + 0.05, 0, lw, lw, lh, pants, { depth: x + y - 0.05 });
      if (Z === 'rook' || Z === 'survivor') { // backpack
        if (f === 'x') sub.box(tx - 0.2, ty + 0.04, lh + 0.1, 0.22, td - 0.08, th * 0.85, '#8B5E3C', { depth: x + y - 0.2 });
        else sub.box(tx + 0.04, ty - 0.2, lh + 0.1, tw - 0.08, 0.22, th * 0.85, '#8B5E3C', { depth: x + y - 0.2 });
      }
      const bodyW = Z === 'bloater' ? tw * 1.25 : tw;
      sub.box(x - bodyW / 2, ty, lh, bodyW, td, th, shirt, { depth: x + y });
      if (Z === 'rook') sub.box(x - tw / 2 - 0.02, ty - 0.02, lh + th - 0.16, tw + 0.04, td + 0.04, 0.16, C.scarf, { depth: x + y + 0.01, r: C.orangeD });
      sub.box(x - hs / 2, y - hs / 2, lh + th, hs, hs, hs, skin, { depth: x + y + 0.02, r: isZ ? C.zskinD : C.skinD });
      if (Z === 'rook') {
        sub.box(x - hs / 2 - 0.03, y - hs / 2 - 0.03, lh + th + hs - 0.05, hs + 0.06, hs + 0.06, 0.13, C.cap, { depth: x + y + 0.03 });
        if (f === 'x') sub.box(x + hs / 2, y - hs / 2, lh + th + hs - 0.05, 0.18, hs, 0.05, C.cap, { depth: x + y + 0.04 });
        else sub.box(x - hs / 2, y + hs / 2, lh + th + hs - 0.05, hs, 0.18, 0.05, C.cap, { depth: x + y + 0.04 });
      }
      if (Z === 'screamer') { const [mx, my] = sub.P(x + hs / 2, y, lh + th + hs * 0.4); sub.add(x + y + 0.05, `<rect x="${mx - 3}" y="${my - 2}" width="6" height="5" fill="#3B2F2F"/>`); }
      // arms
      const ah = lh + th - 0.3 * k, al = isZ ? 0.55 * k : 0.2;
      if (f === 'x') {
        sub.box(x - 0.1, ty - 0.17 * k, ah, al + 0.15, 0.17 * k, 0.17 * k, isZ ? skin : shirt, { depth: x + y - 0.02 });
        sub.box(x - 0.1, ty + td, ah, al + 0.15, 0.17 * k, 0.17 * k, isZ ? skin : shirt, { depth: x + y + 0.05 });
      } else {
        sub.box(tx - 0.17 * k, y - 0.1, ah, 0.17 * k, al + 0.15, 0.17 * k, isZ ? skin : shirt, { depth: x + y - 0.02 });
        sub.box(tx + tw, y - 0.1, ah, 0.17 * k, al + 0.15, 0.17 * k, isZ ? skin : shirt, { depth: x + y + 0.05 });
      }
      if (o.weapon === 'crowbar') {
        const [a, b] = [sub.P(x + 0.25, y + 0.35, lh + 0.2), sub.P(x + 0.95, y + 0.25, lh + th + 0.9)];
        sub.add(x + y + 0.2, `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="#8E959C" stroke-width="${Math.max(2, this.u * 0.12)}" stroke-linecap="round"/>`);
      }
    }
    let g = sub.render();
    if (o.shadow !== false) { const [sx, sy] = this.P(x, y, 0); g = `<ellipse cx="${sx}" cy="${sy}" rx="${this.u * 0.55 * k}" ry="${this.u * 0.28 * k}" fill="#000" opacity=".12"/>` + g; }
    return this.add(o.depth ?? x + y + 0.4, g);
  }
}

// convenience: wrap scene in <svg>
function svgWrap(w, h, inner, bg = 'none') { return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg !== 'none' ? `<rect width="100%" height="100%" fill="${bg}"/>` : ''}${inner}</svg>`; }

// Small icon set (24×24 viewBox, flat, palette-only)
const ICON = {
  crowbar: `<svg viewBox="0 0 24 24"><path d="M6 20 L17 5 L20 6" stroke="#8E959C" stroke-width="2.6" fill="none" stroke-linecap="round"/></svg>`,
  bat: `<svg viewBox="0 0 24 24"><path d="M5 20 L18 5" stroke="${'#C48A55'}" stroke-width="4" stroke-linecap="round"/><path d="M5 20 L8 17" stroke="#7E5430" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  axe: `<svg viewBox="0 0 24 24"><path d="M7 21 L16 5" stroke="#8E5A30" stroke-width="2.6" stroke-linecap="round"/><path d="M13 4 L20 6 L17 12 Z" fill="#9AA0A6"/></svg>`,
  flashlight: `<svg viewBox="0 0 24 24"><rect x="3" y="10" width="8" height="5" fill="#4A524C"/><rect x="11" y="9" width="3" height="7" fill="#66763F"/><polygon points="14,9 22,5 22,20 14,16" fill="#F7D46A" opacity=".8"/></svg>`,
  bow: `<svg viewBox="0 0 24 24"><path d="M7 3 Q20 12 7 21" stroke="#8E5A30" stroke-width="2.4" fill="none"/><line x1="7" y1="3" x2="7" y2="21" stroke="#5B635D" stroke-width="1"/><line x1="4" y1="12" x2="19" y2="12" stroke="#4A524C" stroke-width="1.6"/></svg>`,
  pistol: `<svg viewBox="0 0 24 24"><path d="M4 8 H20 V12 H11 L9 19 H6 L7 12 H4 Z" fill="#4A524C"/></svg>`,
  backpack: `<svg viewBox="0 0 24 24"><rect x="5" y="6" width="14" height="15" rx="2" fill="#B57A47"/><rect x="5" y="6" width="7" height="15" fill="#C48A55"/><rect x="8" y="13" width="8" height="5" fill="#8E5A30"/><rect x="11" y="15" width="2" height="2" fill="#E8761C"/></svg>`,
  scrap: `<svg viewBox="0 0 24 24"><polygon points="4,16 10,8 14,14" fill="#9AA0A6"/><polygon points="10,18 18,9 20,18" fill="#7D8288"/><circle cx="16" cy="6" r="2.5" fill="none" stroke="#ABA598" stroke-width="1.6"/></svg>`,
  wood: `<svg viewBox="0 0 24 24"><rect x="3" y="13" width="18" height="5" rx="2.5" fill="#B57A47"/><rect x="4" y="7" width="16" height="5" rx="2.5" fill="#C48A55"/><circle cx="19" cy="9.5" r="2" fill="#E3CFA0"/></svg>`,
  nails: `<svg viewBox="0 0 24 24"><g stroke="#7D8288" stroke-width="2" stroke-linecap="round"><line x1="6" y1="5" x2="9" y2="19"/><line x1="12" y1="5" x2="12" y2="19"/><line x1="18" y1="5" x2="15" y2="19"/></g><g stroke="#4A524C" stroke-width="3" stroke-linecap="round"><line x1="4.5" y1="5" x2="7.5" y2="5"/><line x1="10.5" y1="5" x2="13.5" y2="5"/><line x1="16.5" y1="5" x2="19.5" y2="5"/></g></svg>`,
  cloth: `<svg viewBox="0 0 24 24"><path d="M4 7 L20 5 L18 19 L5 18 Z" fill="#8FA7B8"/><path d="M4 7 L20 5 L19 9 L4 11 Z" fill="#A9BDCB"/></svg>`,
  fuel: `<svg viewBox="0 0 24 24"><rect x="5" y="6" width="13" height="15" rx="2" fill="#D9534F"/><rect x="5" y="6" width="6" height="15" fill="#E06A63"/><rect x="13" y="3" width="4" height="4" fill="#4A524C"/></svg>`,
  food: `<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="14" rx="1.5" fill="#ABA598"/><rect x="6" y="9" width="12" height="7" fill="#E8761C"/><rect x="6" y="9" width="6" height="7" fill="#F28C28"/></svg>`,
  water: `<svg viewBox="0 0 24 24"><rect x="8" y="3" width="8" height="3" fill="#4A524C"/><path d="M7 7 H17 L18 21 H6 Z" fill="#6FA8CF"/><path d="M7 7 H12 V21 H6 Z" fill="#86B9DA"/></svg>`,
  med: `<svg viewBox="0 0 24 24"><rect x="4" y="6" width="16" height="13" rx="2" fill="#FFFFFF" stroke="#D6D1C6"/><rect x="10.5" y="8.5" width="3" height="8" fill="#D9534F"/><rect x="8" y="11" width="8" height="3" fill="#D9534F"/></svg>`,
  battery: `<svg viewBox="0 0 24 24"><rect x="4" y="7" width="15" height="10" rx="1.5" fill="#4A524C"/><rect x="19" y="10" width="2" height="4" fill="#4A524C"/><rect x="6" y="9" width="8" height="6" fill="#F7D46A"/></svg>`,
  bottle: `<svg viewBox="0 0 24 24"><rect x="10" y="3" width="4" height="5" fill="#7BA857"/><path d="M8 9 Q12 6 16 9 V21 H8 Z" fill="#8DB563"/></svg>`,
  wire: `<svg viewBox="0 0 24 24"><path d="M4 12 C 8 4, 10 20, 14 12 S 20 6, 21 12" stroke="#E8761C" stroke-width="2" fill="none"/></svg>`,
  gear: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="none" stroke="#7D8288" stroke-width="4" stroke-dasharray="3 2.2"/><circle cx="12" cy="12" r="3.2" fill="#ABA598"/></svg>`,
  wall: `<svg viewBox="0 0 24 24"><polygon points="3,12 13,7 21,11 11,16" fill="#FBFAF7"/><polygon points="3,12 11,16 11,21 3,17" fill="#D6D1C6"/><polygon points="11,16 21,11 21,16 11,21" fill="#ABA598"/></svg>`,
  gate: `<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" fill="#C48A55"/><rect x="3" y="7" width="9" height="13" fill="#B57A47"/><line x1="3" y1="13" x2="21" y2="13" stroke="#7E5430" stroke-width="1.6"/></svg>`,
  spike: `<svg viewBox="0 0 24 24"><rect x="3" y="17" width="18" height="3" fill="#8E5A30"/><polygon points="5,17 7,7 9,17" fill="#ABA598"/><polygon points="10,17 12,5 14,17" fill="#9AA0A6"/><polygon points="15,17 17,8 19,17" fill="#ABA598"/></svg>`,
  floodlight: `<svg viewBox="0 0 24 24"><polygon points="9,8 22,3 22,21 9,14" fill="#F7D46A" opacity=".55"/><rect x="5" y="7" width="5" height="7" fill="#3C3C3A"/><rect x="6.5" y="14" width="2" height="7" fill="#4A4A48"/></svg>`,
  generator: `<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="11" rx="1.5" fill="#E8B83A"/><rect x="3" y="8" width="9" height="11" fill="#F7D46A"/><rect x="6" y="11" width="5" height="4" fill="#4A524C"/></svg>`,
  crop: `<svg viewBox="0 0 24 24"><rect x="3" y="15" width="18" height="5" fill="#8E5A30"/><path d="M7 15 V9 M7 11 L4 8 M7 11 L10 8 M16 15 V8 M16 10 L13 7 M16 10 L19 7" stroke="#7BA857" stroke-width="2" fill="none"/></svg>`,
  box: `<svg viewBox="0 0 24 24"><polygon points="3,9 12,5 21,9 12,13" fill="#D19A63"/><polygon points="3,9 12,13 12,21 3,17" fill="#C48A55"/><polygon points="12,13 21,9 21,17 12,21" fill="#8E5A30"/></svg>`,
  bench: `<svg viewBox="0 0 24 24"><rect x="3" y="9" width="18" height="4" fill="#C48A55"/><rect x="4" y="13" width="3" height="8" fill="#8E5A30"/><rect x="17" y="13" width="3" height="8" fill="#8E5A30"/><rect x="8" y="5" width="6" height="4" fill="#9AA0A6"/></svg>`,
  tower: `<svg viewBox="0 0 24 24"><polygon points="5,9 12,3 19,9" fill="#6F8F5E"/><rect x="6" y="9" width="12" height="4" fill="#B57A47"/><path d="M7 13 L6 22 M17 13 L18 22 M7 14 L17 21 M17 14 L7 21" stroke="#8E5A30" stroke-width="1.6"/></svg>`,
  paint: `<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="1.5" fill="#6F8F5E"/><rect x="5" y="10" width="7" height="11" fill="#82A36F"/><path d="M6 10 Q12 3 18 10" stroke="#4A524C" stroke-width="1.6" fill="none"/></svg>`,
  radio: `<svg viewBox="0 0 24 24"><rect x="4" y="9" width="16" height="11" rx="2" fill="#4A524C"/><circle cx="9" cy="14.5" r="3" fill="#ABA598"/><rect x="13" y="12" width="5" height="2" fill="#F7D46A"/><line x1="16" y1="9" x2="19" y2="3" stroke="#4A524C" stroke-width="1.6"/></svg>`,
  map: `<svg viewBox="0 0 24 24"><polygon points="3,6 9,4 15,6 21,4 21,18 15,20 9,18 3,20" fill="#A5CA78"/><polygon points="9,4 15,6 15,20 9,18" fill="#8DB563"/><circle cx="14" cy="11" r="2" fill="#E8761C"/></svg>`,
  skull: `<svg viewBox="0 0 24 24"><rect x="6" y="5" width="12" height="11" rx="4" fill="#B2C49A"/><rect x="8" y="15" width="8" height="4" fill="#8EA176"/><rect x="8.5" y="9" width="2.5" height="3" fill="#26302A"/><rect x="13" y="9" width="2.5" height="3" fill="#26302A"/></svg>`,
  sun: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="#F7D46A"/><g stroke="#F7D46A" stroke-width="2"><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/></g></svg>`,
  moon: `<svg viewBox="0 0 24 24"><path d="M15 3 A9 9 0 1 0 21 15 A7 7 0 0 1 15 3 Z" fill="#E9E4D4"/></svg>`,
  storm: `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="8" ry="5" fill="#8E959C"/><polygon points="12,13 9,19 12,18 10,23 16,15 13,16 15,13" fill="#F7D46A"/></svg>`,
  fog: `<svg viewBox="0 0 24 24"><g stroke="#ABA598" stroke-width="2.4" stroke-linecap="round"><line x1="3" y1="8" x2="17" y2="8"/><line x1="7" y1="13" x2="21" y2="13"/><line x1="3" y1="18" x2="15" y2="18"/></g></svg>`,
  cold: `<svg viewBox="0 0 24 24"><g stroke="#6FA8CF" stroke-width="2" stroke-linecap="round"><line x1="12" y1="3" x2="12" y2="21"/><line x1="4" y1="7.5" x2="20" y2="16.5"/><line x1="4" y1="16.5" x2="20" y2="7.5"/></g></svg>`,
  fire: `<svg viewBox="0 0 24 24"><path d="M12 2 C 15 7, 19 9, 18 15 A6 6 0 0 1 6 15 C 6 11, 9 10, 9 6 C 11 8, 11 9, 12 2 Z" fill="#E8761C"/><path d="M12 11 C 14 13, 15 15, 14 17 A2.5 2.5 0 0 1 10 17 C 10 15, 11 14, 12 11 Z" fill="#F7D46A"/></svg>`,
  toxic: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="#C6D86A"/><circle cx="12" cy="12" r="2.5" fill="#26302A"/><path d="M12 12 L8 5 A8 8 0 0 1 16 5 Z M12 12 L20 13 A8 8 0 0 1 16 19.5 Z M12 12 L8 19.5 A8 8 0 0 1 4 13 Z" fill="#26302A"/></svg>`,
  heat: `<svg viewBox="0 0 24 24"><rect x="10" y="3" width="4" height="13" rx="2" fill="#D6D1C6"/><circle cx="12" cy="18" r="4" fill="#D9534F"/><rect x="11" y="8" width="2" height="9" fill="#D9534F"/></svg>`,
  lock: `<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2" fill="#ABA598"/><path d="M8 10 V7 A4 4 0 0 1 16 7 V10" stroke="#ABA598" stroke-width="2.4" fill="none"/></svg>`,
  boot: `<svg viewBox="0 0 24 24"><path d="M7 3 H13 V14 L20 16 V20 H6 Z" fill="#4A4A48"/><path d="M7 3 H10 V20 H6 Z" fill="#5B5B58"/></svg>`,
  jacket: `<svg viewBox="0 0 24 24"><path d="M8 4 L4 8 L5 21 H19 L20 8 L16 4 L12 7 Z" fill="#66763F"/><path d="M8 4 L4 8 L5 21 H12 V7 Z" fill="#82935A"/></svg>`,
  cap: `<svg viewBox="0 0 24 24"><path d="M5 14 A7 7 0 0 1 19 14 Z" fill="#6E9A55"/><rect x="12" y="13" width="9" height="2.5" rx="1" fill="#5A8441"/></svg>`,
  gloves: `<svg viewBox="0 0 24 24"><path d="M7 21 V10 L9 6 L11 9 L13 5 L15 9 L17 7 V21 Z" fill="#8E5A30"/></svg>`,
  molotov: `<svg viewBox="0 0 24 24"><path d="M8 10 Q12 7 16 10 V21 H8 Z" fill="#8DB563"/><rect x="10.5" y="5" width="3" height="5" fill="#E9E4D4"/><path d="M12 1 C 14 3, 14 5, 12 5.5 C 10 5, 10 3, 12 1 Z" fill="#E8761C"/></svg>`,
  firecracker: `<svg viewBox="0 0 24 24"><rect x="7" y="9" width="10" height="11" rx="1.5" fill="#D9534F"/><rect x="7" y="9" width="5" height="11" fill="#E06A63"/><path d="M12 9 Q 13 5, 16 4" stroke="#4A524C" stroke-width="1.4" fill="none"/><circle cx="16.5" cy="3.5" r="1.6" fill="#F7D46A"/></svg>`,
};
