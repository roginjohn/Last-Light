import * as THREE from 'three';

/**
 * Pooled particles (B08): little cubes with ballistic motion, one instanced draw call. Spawning
 * reuses dead slots (or the oldest live one), so a hit never allocates. Particles that land can
 * report where, for blood splats.
 */
export class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly maxLife: Float32Array;
  private readonly size: Float32Array;
  private readonly color: Float32Array;
  /** 1 while flying, 0 once landed. */
  private readonly flying: Uint8Array;
  /** Caller's tag, passed back on landing (e.g. 1 = blood that leaves a splat). */
  private readonly tag: Uint8Array;
  private readonly m = new THREE.Matrix4();
  private readonly c = new THREE.Color();
  private next = 0;
  private alive = 0;

  constructor(
    readonly capacity: number,
    private readonly groundHeight: (x: number, z: number) => number,
  ) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.c.set('#ffffff')); // allocates instanceColor once
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 0;
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.life = new Float32Array(capacity);
    this.maxLife = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.color = new Float32Array(capacity * 3);
    this.flying = new Uint8Array(capacity);
    this.tag = new Uint8Array(capacity);
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
    tag = 0,
  ): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.size[i] = size;
    this.color[i * 3] = r;
    this.color[i * 3 + 1] = g;
    this.color[i * 3 + 2] = b;
    this.flying[i] = 1;
    this.tag[i] = tag;
  }

  /** Steps every particle; calls `onLand(x, z, tag)` the moment one hits the ground. */
  update(dt: number, onLand?: (x: number, z: number, tag: number) => void): void {
    if (dt <= 0 && this.mesh.count === 0) return;
    let n = 0;
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i]! <= 0) continue;
      this.life[i] = this.life[i]! - dt;
      if (this.life[i]! <= 0) continue;
      const p = i * 3;
      if (this.flying[i]) {
        this.vel[p + 1] = this.vel[p + 1]! - 9.8 * dt;
        this.pos[p] = this.pos[p]! + this.vel[p]! * dt;
        this.pos[p + 1] = this.pos[p + 1]! + this.vel[p + 1]! * dt;
        this.pos[p + 2] = this.pos[p + 2]! + this.vel[p + 2]! * dt;
        const ground = this.groundHeight(this.pos[p]!, this.pos[p + 2]!) + 0.02;
        if (this.pos[p + 1]! <= ground) {
          this.pos[p + 1] = ground;
          this.flying[i] = 0;
          onLand?.(this.pos[p]!, this.pos[p + 2]!, this.tag[i]!);
        }
      }
      // Shrink over the last 40% of life.
      const s = this.size[i]! * Math.min(1, this.life[i]! / (this.maxLife[i]! * 0.4));
      this.m.makeScale(s, this.flying[i] ? s : s * 0.3, s).setPosition(this.pos[p]!, this.pos[p + 1]!, this.pos[p + 2]!);
      this.mesh.setMatrixAt(n, this.m);
      this.mesh.setColorAt(n, this.c.setRGB(this.color[p]!, this.color[p + 1]!, this.color[p + 2]!));
      n++;
    }
    this.alive = n;
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  get liveCount(): number {
    return this.alive;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
