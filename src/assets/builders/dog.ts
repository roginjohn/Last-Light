import * as THREE from 'three';
import { at, box, rbox, type BuildKit } from '../kit';

/** Scout's joints (B24): the pivots his clips turn. */
export type DogJoint = 'body' | 'head' | 'jaw' | 'tail' | 'legFL' | 'legFR' | 'legBL' | 'legBR' | 'earL' | 'earR';

export interface DogRig {
  root: THREE.Group;
  joints: Record<DogJoint, THREE.Object3D>;
}

const COAT = '#A8784A',
  SADDLE = '#4B3A2B',
  BELLY = '#D8C29E',
  NOSE = '#1F1A17';

/**
 * Scout, a shepherd mix (B24, mockup 17): a segmented low-poly dog about 0.6 m at the shoulder,
 * facing +z. Each leg pivots at the hip or shoulder, the head at the neck, the jaw and ears on the
 * head, the tail at its root; `body` carries them all, so his clips bob and tilt it as a whole.
 */
export function dog(k: BuildKit): DogRig {
  const root = new THREE.Group();
  root.name = 'scout';
  const char = { role: 'char' as const, roughness: 0.85 };
  const body = new THREE.Group();
  body.position.y = 0.5;
  root.add(body);
  body.add(at(k.mesh(rbox(0.3, 0.28, 0.78, 0.08, 2), COAT, char), 0, 0, 0));
  body.add(at(k.mesh(rbox(0.31, 0.12, 0.5, 0.05, 1), SADDLE, char), 0, 0.1, -0.06));
  body.add(at(k.mesh(rbox(0.24, 0.08, 0.6, 0.04, 1), BELLY, char), 0, -0.12, 0.02));
  // Neck and head.
  const head = new THREE.Group();
  head.position.set(0, 0.16, 0.36);
  body.add(head);
  head.add(at(k.mesh(rbox(0.16, 0.22, 0.16, 0.05, 1), COAT, char), 0, 0.04, 0.02, 0, -0.5));
  head.add(at(k.mesh(rbox(0.22, 0.2, 0.22, 0.06, 2), COAT, char), 0, 0.16, 0.12));
  head.add(at(k.mesh(rbox(0.12, 0.1, 0.16, 0.03, 1), BELLY, char), 0, 0.12, 0.29));
  head.add(at(k.mesh(box(0.05, 0.04, 0.04), NOSE, char), 0, 0.16, 0.37));
  const jaw = new THREE.Group();
  jaw.position.set(0, 0.08, 0.2);
  head.add(jaw);
  jaw.add(at(k.mesh(box(0.1, 0.03, 0.14), BELLY, char), 0, 0, 0.07));
  const ear = (x: number) => {
    const e = new THREE.Group();
    e.position.set(x, 0.26, 0.08);
    e.add(at(k.mesh(new THREE.ConeGeometry(0.05, 0.12, 4), SADDLE, char), 0, 0.05, 0, 0, Math.PI / 4));
    head.add(e);
    return e;
  };
  const earL = ear(-0.07),
    earR = ear(0.07);
  // Tail.
  const tail = new THREE.Group();
  tail.position.set(0, 0.08, -0.38);
  body.add(tail);
  tail.add(at(k.mesh(rbox(0.06, 0.06, 0.32, 0.03, 1), SADDLE, char), 0, 0.02, -0.15, 0, 0.5));
  // Legs: pivots at the top, the paw at the ground.
  const leg = (x: number, z: number, back: boolean) => {
    const l = new THREE.Group();
    l.position.set(x, -0.08, z);
    l.add(at(k.mesh(rbox(0.09, back ? 0.24 : 0.22, 0.12, 0.03, 1), COAT, char), 0, -0.1, back ? -0.02 : 0));
    l.add(at(k.mesh(box(0.07, 0.22, 0.07), back ? SADDLE : COAT, char), 0, -0.3, back ? -0.04 : 0.01));
    l.add(at(k.mesh(box(0.08, 0.04, 0.11), BELLY, char), 0, -0.4, 0.03));
    body.add(l);
    return l;
  };
  const joints: Record<DogJoint, THREE.Object3D> = {
    body,
    head,
    jaw,
    tail,
    legFL: leg(-0.1, 0.27, false),
    legFR: leg(0.1, 0.27, false),
    legBL: leg(-0.1, -0.27, true),
    legBR: leg(0.1, -0.27, true),
    earL,
    earR,
  };
  return { root, joints };
}
