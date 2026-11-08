import * as THREE from 'three';

/**
 * Ground decals (B08, BUILD_PLAN.md §5.2): blood pools and splats as pooled flat discs in one
 * instanced draw call. Each instance grows, then fades, from per-instance timings and a time
 * uniform: no per-frame CPU work. A ring buffer reuses the oldest decal, so spawning never allocates.
 */
export class DecalPool {
  readonly mesh: THREE.InstancedMesh;
  private readonly timing: THREE.InstancedBufferAttribute; // spawn time, grow time, fade start, fade time
  private readonly time: THREE.IUniform<number> = { value: 0 };
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly p = new THREE.Vector3();
  private readonly c = new THREE.Color();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private next = 0;
  private used = 0;

  constructor(
    readonly capacity: number,
    private readonly groundHeight: (x: number, z: number) => number,
  ) {
    const geo = new THREE.CircleGeometry(1, 12).rotateX(-Math.PI / 2);
    this.timing = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    geo.setAttribute('aDecal', this.timing);
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.25,
      metalness: 0,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aDecal;\nuniform float uTime;\nvarying float vAlpha;')
        .replace(
          '#include <begin_vertex>',
          [
            'float age = uTime - aDecal.x;',
            'float grow = clamp(age / max(aDecal.y, 0.001), 0.0, 1.0);',
            'vec3 transformed = vec3(position.x * mix(0.25, 1.0, sqrt(grow)), position.y, position.z * mix(0.25, 1.0, sqrt(grow)));',
            'vAlpha = 1.0 - clamp((age - aDecal.z) / max(aDecal.w, 0.001), 0.0, 1.0);',
          ].join('\n'),
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vAlpha;')
        .replace('#include <opaque_fragment>', 'diffuseColor.a *= vAlpha;\n#include <opaque_fragment>');
    };
    mat.customProgramCacheKey = () => 'decal';
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.setColorAt(0, this.c.set('#ffffff'));
    this.mesh.frustumCulled = false;
    this.mesh.userData.noAO = true;
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
  }

  /** A disc of `radius` that grows over `grow` s, stays, then fades out over `fade` s starting at `fadeAt` s. */
  spawn(x: number, z: number, radius: number, r: number, g: number, b: number, grow: number, fadeAt: number, fade: number, yaw = 0): void {
    const i = this.next;
    this.next = (this.next + 1) % this.capacity;
    this.used = Math.min(this.capacity, this.used + 1);
    this.p.set(x, this.groundHeight(x, z) + 0.02 + i * 0.0002, z); // tiny lift per slot: no z-fighting between overlaps
    this.m.compose(this.p, this.q.setFromAxisAngle(this.up, yaw), this.s.set(radius, 1, radius));
    this.mesh.setMatrixAt(i, this.m);
    this.mesh.setColorAt(i, this.c.setRGB(r, g, b));
    this.timing.setXYZW(i, this.time.value, grow, fadeAt, fade);
    this.mesh.count = this.used;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.timing.needsUpdate = true;
  }

  update(dt: number): void {
    this.time.value += dt;
  }

  get count(): number {
    return this.used;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
