import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// The column in the middle of the helix: a twisted tower of chrome cubes running from `top` down.
// Around the card in view the tower bursts open: cubes drift out, tumble and close back as you scroll on.
// Returns { group, update(time, accent, view) }; view = { yMin, yMax } is the band on screen
// (helix coordinates), and the burst sits in its middle, at the current card.

const S = 0.24; // cube size
// Half-height of the burst. The card hides the column right behind it (about ±1.5 up and down,
// ±2.5 sideways at the column's depth), so the burst must reach past the card's edges to be seen.
const BURST = 2.8;
// Cards stand 3.7 from the axis, and a card tilted toward the cursor brings its edge to ~3.45.
// No cube may fly further than this (centre distance; the cube's own half-size is added on top).
const R_MAX = 3.0;

export function createCore({ top, span, rand }) {
  const group = new THREE.Group();
  const geo = new RoundedBoxGeometry(S, S, S, 2, 0.035);
  const cells = [];
  const grid = [-1.5, -0.5, 0.5, 1.5];
  const layers = Math.round(span / (S * 1.1));
  for (let l = 0; l < layers; l++) {
    const y = top - l * S * 1.1;
    for (const gx of grid)
      for (const gz of grid) {
        const edge = Math.abs(gx) === 1.5 || Math.abs(gz) === 1.5;
        if (!edge || rand() < 0.14) continue;
        cells.push({ gx: gx * S * 1.08, gz: gz * S * 1.08, y, ph: rand(), spin: rand() - 0.5, glow: rand() < 0.09 });
      }
  }
  const plain = cells.filter((c) => !c.glow);
  const lit = cells.filter((c) => c.glow);
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x9ea7bc,
    metalness: 0.85,
    roughness: 0.16,
    iridescence: 1,
    iridescenceIOR: 1.7,
    clearcoat: 1,
    envMapIntensity: 1.1,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const meshA = new THREE.InstancedMesh(geo, mat, plain.length);
  const meshB = new THREE.InstancedMesh(geo, glowMat, lit.length);
  meshA.frustumCulled = meshB.frustumCulled = false;
  group.add(meshA, meshB);

  const d = new THREE.Object3D();
  let open = 0; // the burst eases open on load (0..1)
  const place = (mesh, list, time, focus) => {
    list.forEach((c, k) => {
      const twist = c.y * 0.35;
      // Bell-shaped burst around the card: widest at its centre, closed BURST above and below.
      const t = Math.max(0, 1 - Math.abs(c.y - focus) / BURST);
      const w = t * t * (3 - 2 * t) * open;
      // Cubes in the burst keep floating, so it looks alive rather than frozen mid-explosion.
      const float = Math.sin(time * 0.9 + c.ph * 6.28) * 0.18;
      // Out past the card's sides, but capped by distance from the axis, not by a factor:
      // corner cubes start √2 further out, and the same factor sent them through the cards.
      const r0 = Math.hypot(c.gx, c.gz);
      const out = Math.min(1 + w * (3 + c.ph * 4 + float), (R_MAX - S * 0.9) / r0);
      const x = c.gx * out;
      const z = c.gz * out;
      d.position.set(
        x * Math.cos(twist) - z * Math.sin(twist),
        c.y + w * ((c.ph - 0.5) * 1.4 + Math.sin(time * 0.7 + c.ph * 9) * 0.12),
        x * Math.sin(twist) + z * Math.cos(twist),
      );
      // Cubes in the burst rock back and forth rather than spin round: every angle is bounded, so
      // scrolling (which moves w) turns them by the same small amount however long the page is open.
      // (Multiplying an ever-growing time by w made them spin faster and faster.)
      const rock = time * (0.5 + Math.abs(c.spin)) + c.ph * 9;
      d.rotation.set(w * (c.ph * 4 + Math.sin(rock) * 1.2), twist + w * (3 + Math.sin(rock * 0.8 + 2) * 1.2), w * (1 - c.ph) * 4);
      d.scale.setScalar(1 - w * 0.3);
      d.updateMatrix();
      mesh.setMatrixAt(k, d.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };

  return {
    group,
    update(time, accent, view) {
      const focus = view ? (view.yMin + view.yMax) / 2 : 0;
      open = Math.min(1, open + 0.012);
      place(meshA, plain, time, focus);
      place(meshB, lit, time, focus);
      glowMat.color.copy(accent).multiplyScalar(2.4);
    },
  };
}
