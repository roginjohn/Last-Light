import * as THREE from 'three';

/** Visual for the B02 sandbox probe: an orange "Rook-coloured" block with a nose so heading is visible. */
export function createProbeVisual(): THREE.Object3D {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 1.2, 0.9),
    new THREE.MeshStandardMaterial({ color: '#E8761C', roughness: 0.6, flatShading: true }),
  );
  body.position.y = 0.6;
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.4), new THREE.MeshStandardMaterial({ color: '#26302A', roughness: 0.8 }));
  nose.position.set(0, 0.85, 0.6);
  for (const m of [body, nose]) m.castShadow = true;
  g.add(body, nose);
  return g;
}
