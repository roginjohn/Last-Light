import type { JSX } from 'preact';

/** Simple glyphs per item (mockup 08 style): a few specific items, then one per category. */
type Draw = (s: number) => JSX.Element;
const ITEM: Record<string, Draw | undefined> = {
  crowbar: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 26 L22 8 Q24 5 27 7" fill="none" stroke="#7d878d" stroke-width="3.2" stroke-linecap="round" />
    </svg>
  ),
  'baseball-bat': (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M7 26 L24 7" stroke="#b77a45" stroke-width="5" stroke-linecap="round" />
      <path d="M7 26 L11 22" stroke="#7a4f2b" stroke-width="3" stroke-linecap="round" />
    </svg>
  ),
  machete: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M9 23 L25 7 Q27 9 24 13 L13 25 Z" fill="#9aa4aa" />
      <path d="M6 27 L10 23" stroke="#4b3a2a" stroke-width="3.5" stroke-linecap="round" />
    </svg>
  ),
  'fire-axe': (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M8 27 L22 9" stroke="#7a4f2b" stroke-width="3" stroke-linecap="round" />
      <path d="M19 6 Q27 6 27 14 L21 11 Z" fill="#c9452f" />
    </svg>
  ),
  nails: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      {[9, 16, 23].map((x) => (
        <g key={x}>
          <rect x={x - 4} y="6" width="8" height="3" rx="1" fill="#6f777c" />
          <path d={`M${x} 9 L${x} 26`} stroke="#6f777c" stroke-width="2.4" stroke-linecap="round" />
        </g>
      ))}
    </svg>
  ),
  bandage: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="6" y="7" width="20" height="18" rx="3" fill="#f6f3ea" stroke="#d9d3c4" />
      <path d="M16 11 V21 M11 16 H21" stroke="#d6453c" stroke-width="3.4" stroke-linecap="round" />
    </svg>
  ),
  flashlight: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="5" y="13" width="14" height="6" rx="2" fill="#4e5559" />
      <path d="M19 12 L25 9 V23 L19 20 Z" fill="#f2c14b" />
    </svg>
  ),
};

const material: Draw = (s) => (
  <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
    <path d="M5 24 L13 12 L18 19 L21 15 L27 24 Z" fill="#8f979b" />
    <circle cx="22" cy="9" r="3" fill="none" stroke="#8f979b" stroke-width="2" />
  </svg>
);
const fallback = (id: string): Draw => ITEM[id] ?? material;

const CATEGORY: Record<string, Draw | undefined> = {
  material,
  food: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="9" y="7" width="14" height="18" rx="2" fill="#e8873a" />
      <rect x="9" y="13" width="14" height="6" fill="#f2b56e" />
    </svg>
  ),
  water: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="13" y="4" width="6" height="4" fill="#3d4a55" />
      <path d="M11 9 H21 V27 H11 Z" fill="#7fb6e3" />
    </svg>
  ),
  medical: (s) => fallback('bandage')(s),
  tool: (s) => fallback('flashlight')(s),
  part: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="6" y="11" width="18" height="10" rx="2" fill="#c9b27a" stroke="#5a5040" stroke-width="2" />
      <rect x="24" y="14" width="3" height="4" fill="#5a5040" />
    </svg>
  ),
  ammo: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M6 16 H24 M20 11 L26 16 L20 21" fill="none" stroke="#7a4f2b" stroke-width="2.6" stroke-linecap="round" />
    </svg>
  ),
  clothing: (s) => (
    <svg width={s} height={s} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M10 7 L6 12 L9 15 L10 13 V26 H22 V13 L23 15 L26 12 L22 7 Q16 11 10 7 Z" fill="#5f7a4a" />
    </svg>
  ),
  weapon: (s) => fallback('crowbar')(s),
};

export function ItemIcon({ item, category, size = 34 }: { item: string; category: string; size?: number }): JSX.Element {
  const draw = ITEM[item] ?? CATEGORY[category] ?? material;
  return draw(size);
}
