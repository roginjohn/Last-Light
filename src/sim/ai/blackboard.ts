import { f32 } from '../components';

/** Per-zombie blackboard (typed arrays, indexed by entity). */
export interface Blackboard {
  state: Uint8Array;
  lod: Uint8Array;
  target: Uint8Array;
  tx: Float32Array;
  tz: Float32Array;
  seenAt: Float32Array;
  seeing: Uint8Array;
  los: Uint8Array;
  nextDecision: Int32Array;
  attackT: Float32Array;
  attackCd: Float32Array;
  struck: Uint8Array;
  stuckT: Float32Array;
  bestDist: Float32Array;
  unstickT: Float32Array;
  ux: Float32Array;
  uz: Float32Array;
  side: Int8Array;
  /** Sent by the night director (B10): always knows where the prey is. */
  hunter: Uint8Array;
  /** Wall being battered, or −1. */
  wall: Int32Array;
  /** 1 while a Brute's wall target is a gate it went for (B23). */
  gateLock: Uint8Array;
}

export function createBlackboard(): Blackboard {
  const n = f32().length;
  return {
    state: new Uint8Array(n),
    lod: new Uint8Array(n),
    target: new Uint8Array(n),
    tx: f32(),
    tz: f32(),
    seenAt: f32().fill(-1e9),
    seeing: new Uint8Array(n),
    los: new Uint8Array(n),
    nextDecision: new Int32Array(n),
    attackT: f32().fill(-1),
    attackCd: f32(),
    struck: new Uint8Array(n),
    stuckT: f32(),
    bestDist: f32().fill(Infinity),
    unstickT: f32(),
    ux: f32(),
    uz: f32(),
    side: new Int8Array(n),
    hunter: new Uint8Array(n),
    wall: new Int32Array(n).fill(-1),
    gateLock: new Uint8Array(n),
  };
}

/** Clears one entity's slots (a recycled id must not inherit the dead zombie's memory). */
export function resetBlackboard(bb: Blackboard, e: number): void {
  bb.state[e] = bb.target[e] = bb.struck[e] = bb.hunter[e] = bb.los[e] = bb.seeing[e] = 0;
  bb.seenAt[e] = -1e9;
  bb.attackT[e] = bb.wall[e] = -1;
  bb.gateLock[e] = 0;
  bb.attackCd[e] = bb.stuckT[e] = bb.unstickT[e] = bb.nextDecision[e] = bb.side[e] = 0;
  bb.bestDist[e] = Infinity;
}
