import type { JSX } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { EN_MAP } from '../strings/enMap';
import { bearing, cellAt, drawMap, pinAt, toWorld, visiblePins, type Layers, type MapCamera } from './draw';
import type { HudStore } from '../store';
import type { MapActions, MapPin, MapView } from './types';
import './map.css';

const M = EN_MAP;
const MIN_SCALE = 0.5,
  MAX_SCALE = 8;
/** A press that moves less than this is a tap, not a drag (pixels). */
const TAP = 6;

type Picked = { kind: 'pin'; pin: MapPin } | { kind: 'spot'; x: number; z: number };

/** What the card says about a picked pin or spot. */
function describe(v: MapView, p: Picked): { title: string; sub: string; at: { x: number; z: number } } {
  if (p.kind === 'pin') return { title: p.pin.name, sub: M.kinds[p.pin.kind], at: p.pin };
  const cell = cellAt(v, p.x, p.z);
  return { title: cell?.seen ? cell.name || M.spot : M.unexplored, sub: M.spot, at: p };
}

/** Fast travel to a picked pin (B38): home or a claimed outpost; or why not now. */
function Travel({ v, picked, go }: { v: MapView; picked: Picked | null; go: (to: string) => void }): JSX.Element | null {
  const id = picked?.kind === 'pin' ? picked.pin.id : '';
  const t = id ? v.travel?.[id] : undefined;
  if (!t) return null;
  return t.why ? (
    <p class="ll-note">{M.travelWhy[t.why] ?? ''}</p>
  ) : (
    <button type="button" class="ll-btn primary" onClick={() => go(id)} data-travel>
      {M.travel(t.minutes)}
    </button>
  );
}

/** Region and objectives (mockup 05's card): tiles explored, masts found, the waypoint. */
function Objectives({ v, phone }: { v: MapView; phone: boolean }): JSX.Element {
  const total = v.base.cols * v.base.rows;
  return (
    <section class={`ll-map-goals ll-panel${phone ? ' phone' : ''}`} aria-label={M.objectives}>
      <h3>{M.region}</h3>
      <dl>
        <dt>{M.explored}</dt>
        <dd data-testid="map-explored">{`${v.count} / ${total}`}</dd>
        <dt>{M.masts}</dt>
        <dd>
          {v.masts.repaired === undefined
            ? M.mastsFound(v.masts.found, v.masts.total)
            : M.mastsRepaired(v.masts.repaired, v.masts.needed ?? 0, v.masts.found)}
        </dd>
        {!phone && (
          <>
            <dt>{M.waypoint}</dt>
            <dd>{v.waypoint ? bearing(v.rook, v.waypoint) : M.none}</dd>
          </>
        )}
      </dl>
      {!phone && <p class="ll-note">{v.masts.found < v.masts.total ? M.nextMasts : M.nextDone}</p>}
    </section>
  );
}

/**
 * The Map tab (B32, mockups 05 and 41): the whole map, flat and north-up, with unseen tiles in
 * fog. Drag to pan, wheel or pinch to zoom; tap a pin or a spot for its card and set the waypoint
 * there. + / − / recentre and the layer toggles sit bottom-left, out of the card's way.
 */
export function MapPanel({ hud, phone = false }: { hud: HudStore; phone?: boolean }): JSX.Element | null {
  const v = hud.map.value;
  return v ? <MapCanvas v={v} a={hud.actions.map} phone={phone} /> : null;
}

/** The map itself: it re-renders with the map's updates, the menu around it doesn't. */
function MapCanvas({ v, a, phone }: { v: MapView; a: MapActions; phone: boolean }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState({ cx: v.rook.x, cz: v.rook.z, scale: phone ? 1.4 : 2 });
  const [size, setSize] = useState({ w: 600, h: 400 });
  const [layers, setLayers] = useState<Layers>({ places: true, masts: true, live: true });
  const [picked, setPicked] = useState<Picked | null>(null);
  // The canvas's real size when there is one: a tap right after opening mustn't use a stale size.
  const c0 = canvas.current;
  const cam: MapCamera = { ...view, up: Math.PI, w: c0?.clientWidth || size.w, h: c0?.clientHeight || size.h };
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  // Fit the canvas to its box (and the screen's pixel density).
  useLayoutEffect(() => {
    const c = canvas.current;
    if (!c) return;
    setSize({ w: c.clientWidth, h: c.clientHeight });
    const ro = new ResizeObserver(() => setSize({ w: c.clientWidth, h: c.clientHeight }));
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext('2d');
    if (!c || !g) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(cam.w * dpr);
    c.height = Math.round(cam.h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMap(g, v, cam, layers, true);
  });

  const zoomBy = (f: number, sx = size.w / 2, sy = size.h / 2) => {
    const before = toWorld(cam, sx, sy);
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.scale * f));
    // Keep the point under the cursor where it is.
    const after = toWorld({ ...cam, scale }, sx, sy);
    setView({ cx: view.cx + before.x - after.x, cz: view.cz + before.z - after.z, scale });
  };
  const local = (e: PointerEvent | WheelEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const onDown = (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    press.current = pointers.current.size === 1 ? { ...p, moved: false } : null;
  };
  const onMove = (e: PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    const others = [...pointers.current.entries()].filter(([id]) => id !== e.pointerId);
    const other = others[0]?.[1];
    if (other) {
      // Pinch: zoom by the change in finger spread, about their midpoint.
      const d0 = Math.hypot(prev.x - other.x, prev.y - other.y),
        d1 = Math.hypot(p.x - other.x, p.y - other.y);
      if (d0 > 0) zoomBy(d1 / d0, (p.x + other.x) / 2, (p.y + other.y) / 2);
    } else {
      setView({ ...view, cx: view.cx - (p.x - prev.x) / view.scale, cz: view.cz - (p.y - prev.y) / view.scale });
      if (press.current && Math.hypot(p.x - press.current.x, p.y - press.current.y) > TAP) press.current.moved = true;
    }
    pointers.current.set(e.pointerId, p);
  };
  const onUp = (e: PointerEvent) => {
    pointers.current.delete(e.pointerId);
    const p = press.current;
    press.current = null;
    if (!p || p.moved) return;
    const pin = pinAt(cam, visiblePins(v, layers), p.x, p.y, e.pointerType === 'mouse' ? 14 : 22);
    setPicked(pin ? { kind: 'pin', pin } : { kind: 'spot', ...toWorld(cam, p.x, p.y) });
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const p = local(e);
    zoomBy(e.deltaY < 0 ? 1.25 : 0.8, p.x, p.y);
  };

  const card = picked ? describe(v, picked) : null;
  const isWaypoint = !!card && !!v.waypoint && Math.hypot(v.waypoint.x - card.at.x, v.waypoint.z - card.at.z) < 1;
  const toggle = (k: keyof Layers) => setLayers({ ...layers, [k]: !layers[k] });
  return (
    <div class={`ll-map${phone ? ' phone' : ''}`}>
      <canvas
        ref={canvas}
        class="ll-map-canvas"
        role="img"
        aria-label={M.canvas(v.count, v.base.cols * v.base.rows)}
        data-testid="map-canvas"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onWheel={onWheel}
      />
      <Objectives v={v} phone={phone} />
      <div class="ll-map-tools">
        <button type="button" class="ll-panel ll-ib" aria-label={M.zoomIn} onClick={() => zoomBy(1.4)}>
          +
        </button>
        <button type="button" class="ll-panel ll-ib" aria-label={M.zoomOut} onClick={() => zoomBy(1 / 1.4)}>
          −
        </button>
        <button
          type="button"
          class="ll-panel ll-ib"
          aria-label={M.recentre}
          onClick={() => setView({ ...view, cx: v.rook.x, cz: v.rook.z })}
        >
          ⌖
        </button>
        {(['masts', 'places', 'live'] as const).map((k) => (
          <button
            key={k}
            type="button"
            class={`ll-panel ll-map-layer${layers[k] ? ' on' : ''}`}
            aria-pressed={layers[k]}
            onClick={() => toggle(k)}
          >
            {M.layers[k]}
          </button>
        ))}
      </div>
      {card && (
        <aside class="ll-map-card ll-panel" aria-label={card.title}>
          <button type="button" class="ll-close" aria-label={M.closeCard} onClick={() => setPicked(null)}>
            ×
          </button>
          <p class="ll-map-kind">{card.sub}</p>
          <h3>{card.title}</h3>
          <p class="ll-note">{bearing(v.rook, card.at)}</p>
          <Travel v={v} picked={picked} go={(to) => a.travel(to)} />
          {isWaypoint ? (
            <button type="button" class="ll-btn" onClick={() => a.waypoint(null)}>
              {M.clear}
            </button>
          ) : (
            <button type="button" class="ll-btn primary" onClick={() => a.waypoint({ x: card.at.x, z: card.at.z })}>
              {M.set}
            </button>
          )}
        </aside>
      )}
    </div>
  );
}
