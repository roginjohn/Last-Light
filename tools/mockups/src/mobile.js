// Shared pieces for the mobile boards 36–43 (mockup tooling only). Needs iso.js (ICON) first.
const PHASE = ['#8fc4e6', '#e8984f', '#34416b', '#f0c48a'];
const SEG = [0.52, 0.11, 0.33, 0.04];
const svg = (inner, vb = '0 0 24 24') => `<svg viewBox="${vb}">${inner}</svg>`;
const MI = {
  pause: svg('<rect x="6.5" y="5" width="4" height="14" rx="1" fill="#F2EFE6"/><rect x="13.5" y="5" width="4" height="14" rx="1" fill="#F2EFE6"/>'),
  map: svg('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="#9BC26E"/><path d="M9 4v14M15 6v14" stroke="#fff" stroke-width="1.4"/><circle cx="12" cy="11" r="2.2" fill="#E8761C"/>'),
  bag: svg('<rect x="5" y="7" width="14" height="13" rx="3" fill="#B97B47"/><path d="M9 7V5.5a3 3 0 0 1 6 0V7" fill="none" stroke="#7a4f2b" stroke-width="2"/><rect x="8" y="11" width="8" height="4" rx="1" fill="#8a5a33"/>'),
  dodge: svg('<path d="M5 15c3-6 9-8 14-5" fill="none" stroke="#F2EFE6" stroke-width="2.4" stroke-linecap="round"/><path d="M16 7l3 3-4 2" fill="none" stroke="#F2EFE6" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  crouch: svg('<circle cx="12" cy="6" r="2.6" fill="#F2EFE6"/><path d="M9 20l2-5-3-3 4-2 3 3 3 1" fill="none" stroke="#F2EFE6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  swap: svg('<path d="M5 9h12l-3-3M19 15H7l3 3" fill="none" stroke="#F2EFE6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>'),
  back: svg('<path d="M15 5l-7 7 7 7" fill="none" stroke="#262A27" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  close: svg('<path d="M6 6l12 12M18 6L6 18" stroke="#262A27" stroke-width="2.6" stroke-linecap="round"/>'),
  rotate: svg('<path d="M18 9a7 7 0 1 0 1 6" fill="none" stroke="#262A27" stroke-width="2.4" stroke-linecap="round"/><path d="M19 4v5h-5" fill="none" stroke="#262A27" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>'),
  check: svg('<path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'),
  plus: svg('<path d="M12 5v14M5 12h14" stroke="#262A27" stroke-width="2.6" stroke-linecap="round"/>'),
  minus: svg('<path d="M5 12h14" stroke="#262A27" stroke-width="2.6" stroke-linecap="round"/>'),
  locate: svg('<circle cx="12" cy="12" r="6" fill="none" stroke="#262A27" stroke-width="2.2"/><circle cx="12" cy="12" r="2" fill="#E8761C"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4" stroke="#262A27" stroke-width="2.2"/>'),
};
const meters = (h, s) => `<div class="mbs"><div class="mb"><i style="width:${h}%;background:#e5605a"></i></div><div class="mb"><i style="width:${s}%;background:#e8b04b"></i></div></div>`;

const M = {
  vitals: (h = 82, s = 64) => `<div class="g vit"><div class="av">R</div>${meters(h, s)}</div>`,
  clock: (title, sub, at = 0.18, icon = ICON.sun) =>
    `<div class="g clk"><span style="display:inline-flex;vertical-align:-5px;width:20px;height:20px;margin:0 6px 0 0">${icon}</span>${title}<span>${sub}</span><div class="cyc">${SEG.map((w, i) => `<i style="width:${w * 100}%;background:${PHASE[i]}"></i>`).join('')}<b style="left:${at * 100}%"></b></div></div>`,
  icons: () => `<div class="g icons"><div class="ib">${MI.map}</div><div class="ib">${MI.bag}</div><div class="ib">${MI.pause}</div></div>`,
  feed: (lines) => `<div class="g feed">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`,
  stick: (sprint = false) => `<div class="g stick">${sprint ? '<div class="rim"></div>' : ''}<div class="knob"></div></div>`,
  quickbar: (items, on = 0) =>
    `<div class="g qb">${items.map((it, i) => `<div class="s${i === on ? ' on' : ''}"><small>${i + 1}</small>${it ? it[0] : ''}${it && it[1] ? `<b>${it[1]}</b>` : ''}</div>`).join('')}</div>`,
  // An arc around Attack (centre 52,52 from the safe area's bottom-right corner): every centre is
  // farther apart than the two radii, so no two buttons touch, and each is at least 52 pt.
  actions: (ctx) => `<div class="g act">
    <div class="ab atk">Attack<small>tap · hold to aim</small></div>
    <div class="ab" style="width:58px;height:58px;right:118px;bottom:23px">${MI.dodge}<small>Dodge</small></div>
    <div class="ab" style="width:52px;height:52px;right:93px;bottom:93px">${MI.crouch}<small>Crouch</small></div>
    <div class="ab" style="width:52px;height:52px;right:167px;bottom:77px">${ICON.crowbar}<small style="margin-top:-2px">Swap</small></div>
    ${ctx ? `<div class="ab" style="width:64px;height:64px;right:20px;bottom:115px;border:3px solid #e8782a">${ctx}</div>` : ''}
  </div>`,
  phone: (inner, cls = '') => `<div class="phone"><div class="scr ${cls}">${inner}<div class="island"></div><div class="homebar"></div></div></div>`,
  ICONS: MI,
};
