import * as THREE from 'three';

// Sparks that stream off the cursor: emitted on a plane just in front of the cards,
// they inherit the pointer's speed, swirl a little and fade out.
const MAX = 1600;

const vert = /* glsl */ `
attribute float aLife;
attribute float aSize;
attribute vec3 aColor;
uniform float uPR;
varying float vLife;
varying vec3 vColor;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  // Points are square sprites; cap the size so a spark right in front of the camera can't fill a big block.
  gl_PointSize = min(aSize * aLife * uPR * (22.0 / max(-mv.z, 0.1)), 48.0);
  gl_Position = projectionMatrix * mv;
  vLife = aLife;
  vColor = aColor;
}
`;

const frag = /* glsl */ `
varying float vLife;
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(vColor * a * a * vLife * 2.4, 1.0);
}
`;

export function createTrail(scene, renderer) {
  const pos = new Float32Array(MAX * 3);
  const life = new Float32Array(MAX);
  const size = new Float32Array(MAX);
  const col = new Float32Array(MAX * 3);
  const vel = new Float32Array(MAX * 3);
  const decay = new Float32Array(MAX);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: { uPR: { value: renderer.getPixelRatio() } },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 10;
  scene.add(points);

  let head = 0;
  let last = null;
  let lastNx = 0;
  let lastNy = 0;
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  const c1 = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);

  let emitted = false;
  function emit(p, vx, vy, accent) {
    emitted = true;
    const i = head;
    head = (head + 1) % MAX;
    const j = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.05;
    pos[i * 3] = p.x + Math.cos(j) * r;
    pos[i * 3 + 1] = p.y + Math.sin(j) * r;
    pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.2;
    // Inherit part of the pointer velocity, plus a random spray.
    vel[i * 3] = vx * 0.25 + (Math.random() - 0.5) * 0.6;
    vel[i * 3 + 1] = vy * 0.25 + (Math.random() - 0.5) * 0.6;
    vel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    life[i] = 1;
    decay[i] = 0.45 + Math.random() * 0.8;
    size[i] = 2.5 + Math.pow(Math.random(), 3) * 9;
    c1.copy(accent).lerp(white, Math.random() * 0.7);
    col[i * 3] = c1.r;
    col[i * 3 + 1] = c1.g;
    col[i * 3 + 2] = c1.b;
  }

  return {
    setPixelRatio(pr) {
      mat.uniforms.uPR.value = pr;
    },
    update(dt, time, camera, pointer, accent, depthZ, enabled) {
      // Where the pointer is on a plane at depthZ (just in front of the active card).
      plane.constant = -depthZ;
      ndc.set(pointer.nx, pointer.ny);
      ray.setFromCamera(ndc, camera);
      const ok = ray.ray.intersectPlane(plane, hit);

      // Emit only when the pointer itself moves on screen. While the camera scrolls the pointer's spot
      // in the world slides too, but a still cursor must not shed sparks.
      const screenMoved = pointer.nx !== lastNx || pointer.ny !== lastNy;
      lastNx = pointer.nx;
      lastNy = pointer.ny;
      if (ok && enabled && pointer.moved) {
        if (last && screenMoved) {
          const dx = hit.x - last.x;
          const dy = hit.y - last.y;
          const dist = Math.hypot(dx, dy);
          const n = Math.min(26, Math.floor(dist * 120));
          const vx = dx / Math.max(dt, 1e-3);
          const vy = dy / Math.max(dt, 1e-3);
          // Spread the emitted sparks along the segment so fast moves leave a continuous trail.
          for (let k = 0; k < n; k++) {
            const t = Math.random();
            emit({ x: last.x + dx * t, y: last.y + dy * t, z: hit.z }, vx, vy, accent);
          }
        }
        last = last || new THREE.Vector3();
        last.copy(hit);
      } else if (!pointer.moved) {
        last = null;
      }

      const drag = Math.exp(-dt * 2.2);
      for (let i = 0; i < MAX; i++) {
        if (life[i] <= 0) continue;
        const k = i * 3;
        // Gentle curl so sparks drift like dust instead of flying straight.
        vel[k] += Math.sin(pos[k + 1] * 2.3 + time * 1.3) * dt * 0.9;
        vel[k + 1] += Math.cos(pos[k] * 2.1 - time * 1.1) * dt * 0.9 + dt * 0.25;
        vel[k] *= drag;
        vel[k + 1] *= drag;
        vel[k + 2] *= drag;
        pos[k] += vel[k] * dt;
        pos[k + 1] += vel[k + 1] * dt;
        pos[k + 2] += vel[k + 2] * dt;
        life[i] = Math.max(0, life[i] - dt * decay[i]);
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aLife.needsUpdate = true;
      // Size and colour change only for new sparks.
      if (emitted) {
        geo.attributes.aSize.needsUpdate = true;
        geo.attributes.aColor.needsUpdate = true;
        emitted = false;
      }
    },
  };
}
