import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { cardVert, cardFrag, dustVert, dustFrag, skyVert, skyFrag } from './shaders.js';
import { makeTitleTexture } from './cardText.js';
import { createCore } from './cores.js';
import { createTrail } from './trail.js';
import { createSanitizePass } from './sanitizePass.js';

// Helix layout: card in slot s sits at angle s*STEP_A on a circle of radius R, STEP_Y lower per slot.
const CW = 3.2;
const CH = 2.0;
const R = 3.7;
const STEP_A = 0.72;
const STEP_Y = 2.1;

const damp = (dt, speed) => 1 - Math.exp(-dt * speed);
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Seeded random so the sculpture and dust look the same on every visit.
function rng(seed) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

const pixelRatio = () => Math.min(window.devicePixelRatio, 1.5);

// Throws when WebGL is unavailable; main.js then falls back to the list view.
export function createWorld(canvas, projects, { reduceMotion = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(pixelRatio());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x05060b, 0.05);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
  const rand = rng(7);

  // ---------- Sky ----------
  const skyU = {
    uTime: { value: 0 },
    uA: { value: new THREE.Color(projects[0].palette[1]) },
    uB: { value: new THREE.Color('#3b2bff') },
  };
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(80, 32, 16),
    new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: skyU, side: THREE.BackSide, depthWrite: false }),
  );
  sky.renderOrder = -1;
  scene.add(sky);

  const helix = new THREE.Group();
  scene.add(helix);
  const trail = createTrail(scene, renderer);

  const accentLight = new THREE.PointLight(0xffffff, 6, 12, 2);
  accentLight.position.set(0, 0.5, R + 1.8);
  scene.add(accentLight);

  // ---------- Central column of cubes; it bursts open around the card in view ----------
  const n = projects.length;
  const top = 8;
  const bottom = -(n - 1) * STEP_Y - 8;
  const span = top - bottom;
  const core = createCore({ top, span, rand });
  const column = core.group;
  helix.add(column);

  // ---------- Cards ----------
  const planeGeo = new THREE.PlaneGeometry(CW, CH, 32, 20);
  const slabGeo = new RoundedBoxGeometry(CW + 0.12, CH + 0.12, 0.1, 4, 0.18);
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;

  // Covers live in public/covers. A video, when there is one, replaces the still once it can play,
  // and the still never takes its place back, whichever of the two arrives first.
  // Videos only play (and download) while their card is on screen.
  const loader = new THREE.TextureLoader();
  const base = import.meta.env.BASE_URL;
  function setCover(u, tex, isVideo) {
    if (u.uCover.value.isVideoTexture && !isVideo) return tex.dispose();
    if (u.uCover.value !== blank) u.uCover.value.dispose();
    u.uCover.value = tex;
    u.uHasCover.value = 1;
  }
  function loadCover(p, u) {
    if (p.cover) {
      loader.load(
        base + p.cover,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
          setCover(u, tex, false);
        },
        undefined,
        () => console.warn(`[covers] could not load ${p.cover}; showing shader art for "${p.title}"`),
      );
    }
    if (!p.video) return null;
    const v = document.createElement('video');
    Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'metadata' });
    v.addEventListener('canplay', () => {
      const tex = new THREE.VideoTexture(v);
      tex.colorSpace = THREE.SRGBColorSpace;
      setCover(u, tex, true);
    }, { once: true });
    v.addEventListener('error', () => console.warn(`[covers] could not load ${p.video}`));
    v.src = base + p.video;
    return v;
  }

  const cards = projects.map((p, i) => {
    const u = {
      uTime: { value: 0 },
      uHover: { value: 0 },
      uAlpha: { value: 0 },
      uVel: { value: 0 },
      uDim: { value: 0 },
      uSeed: { value: i * 1.37 + 0.5 },
      uKind: { value: p.pattern },
      uC1: { value: new THREE.Color(p.palette[0]) },
      uC2: { value: new THREE.Color(p.palette[1]) },
      uC3: { value: new THREE.Color(p.palette[2]) },
      uRes: { value: new THREE.Vector2(CW, CH) },
      uMouse: { value: new THREE.Vector2() },
      uText: { value: blank },
      uCover: { value: blank },
      uHasCover: { value: 0 },
      uBand: { value: 0.3 },
    };
    const front = new THREE.Mesh(
      planeGeo,
      new THREE.ShaderMaterial({ vertexShader: cardVert, fragmentShader: cardFrag, uniforms: u, transparent: true }),
    );
    front.position.z = 0.056;
    front.renderOrder = 2;
    front.userData.index = i;
    const slabMat = new THREE.MeshPhysicalMaterial({
      color: 0x8f9ab3,
      metalness: 0,
      roughness: 0.12,
      transparent: true,
      opacity: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.08,
      iridescence: 0.5,
      envMapIntensity: 1.3,
      depthWrite: false,
    });
    const slab = new THREE.Mesh(slabGeo, slabMat);
    slab.renderOrder = 1;
    const group = new THREE.Group();
    group.add(slab, front);
    // Start scattered far out; the intro pulls them in.
    group.position.set(Math.sin(i * STEP_A) * R * 3, -i * STEP_Y - 6, Math.cos(i * STEP_A) * R * 3);
    helix.add(group);
    const video = loadCover(p, u);
    return { group, front, slabMat, u, video, playing: false, alpha: 0, hover: 0, ry: i * STEP_A, tiltX: 0, tiltY: 0 };
  });

  // ---------- Dust: clouds around each card in its colors, plus sparse dust along the column ----------
  const DN = 9000;
  const pos = new Float32Array(DN * 3);
  const col = new Float32Array(DN * 3);
  const rnd = new Float32Array(DN);
  const size = new Float32Array(DN);
  const tmp = new THREE.Color();
  const gauss = () => (rand() + rand() + rand() - 1.5) / 1.5;
  for (let k = 0; k < DN; k++) {
    let x, y, z;
    if (rand() < 0.7) {
      const j = Math.floor(rand() * n);
      const a = j * STEP_A + 0.5 + gauss() * 0.9;
      const r = R * (0.45 + rand() * 0.9);
      x = Math.sin(a) * r;
      z = Math.cos(a) * r;
      y = -j * STEP_Y - 0.6 + gauss() * 1.6;
      tmp.set(projects[j].palette[rand() < 0.65 ? 1 : 2]).multiplyScalar(0.6 + rand() * 0.9);
    } else {
      const a = rand() * Math.PI * 2;
      const r = 0.8 + rand() * 10;
      x = Math.sin(a) * r;
      z = Math.cos(a) * r;
      y = top - rand() * span;
      tmp.setRGB(0.45, 0.5, 0.75).multiplyScalar(0.3 + rand() * 0.5);
    }
    pos.set([x, y, z], k * 3);
    col.set([tmp.r, tmp.g, tmp.b], k * 3);
    rnd[k] = rand();
    size[k] = 0.6 + Math.pow(rand(), 3) * 3.2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  dustGeo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  dustGeo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
  dustGeo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  const dustU = { uTime: { value: 0 }, uPR: { value: renderer.getPixelRatio() }, uAlpha: { value: 0 } };
  const dust = new THREE.Points(
    dustGeo,
    new THREE.ShaderMaterial({
      vertexShader: dustVert,
      fragmentShader: dustFrag,
      uniforms: dustU,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  dust.renderOrder = 3;
  dust.frustumCulled = false;
  helix.add(dust);

  // ---------- Post ----------
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(createSanitizePass());
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.6, 0.88);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ---------- Camera rig ----------
  let baseDist = 6.6;
  const tan = () => Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const viewAt = (dist) => {
    const h = 2 * tan() * dist;
    return { w: h * camera.aspect, h };
  };
  const cam = { dist: 16, offX: 0, offY: 0, parX: 0, parY: 0 };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    // Re-read the pixel ratio: the window may have moved to a screen with a different density.
    renderer.setPixelRatio(pixelRatio());
    composer.setPixelRatio(pixelRatio());
    dustU.uPR.value = pixelRatio();
    trail.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // On narrow screens back off so the card fills ~86% of the width.
    baseDist = Math.max(6.6, CW / 0.86 / (2 * tan() * camera.aspect));
  }
  resize();

  const accent = new THREE.Color(projects[0].palette[1]);
  const accentTarget = accent.clone();

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const pickable = [];

  return {
    resize,

    buildTitles() {
      cards.forEach((c, i) => {
        const { tex, band } = makeTitleTexture(projects[i], renderer);
        c.u.uText.value = tex;
        c.u.uBand.value = band;
      });
    },

    setAccent(hex) {
      accentTarget.set(hex);
    },

    pick(nx, ny) {
      ndc.set(nx, ny);
      raycaster.setFromCamera(ndc, camera);
      pickable.length = 0;
      for (const c of cards) if (c.alpha > 0.4) pickable.push(c.front);
      const hits = raycaster.intersectObjects(pickable, false);
      return hits.length ? hits[0].object.userData.index : -1;
    },

    update(dt, time, s) {
      const portrait = camera.aspect < 0.9;

      // Camera: dolly and pan per mode, plus mouse parallax.
      let dist = baseDist;
      let offX = 0;
      let offY = 0;
      if (s.open >= 0) {
        dist = baseDist * 0.92;
        const v = viewAt(dist);
        if (portrait) offY = -v.h * 0.2;
        else offX = v.w * 0.235;
      } else if (s.mode === 'list') {
        dist = baseDist * 1.9;
        if (!portrait) offX = -viewAt(dist).w * 0.2;
      } else if (s.about) {
        dist = baseDist * 1.5;
      }
      dist *= 1 + (1 - s.intro) * 1.6;
      const kc = damp(dt, 3.2);
      cam.dist += (dist - cam.dist) * kc;
      cam.offX += (offX - cam.offX) * kc;
      cam.offY += (offY - cam.offY) * kc;
      cam.parX += (s.pointer.nx * 0.45 - cam.parX) * damp(dt, 3);
      cam.parY += (s.pointer.ny * 0.3 - cam.parY) * damp(dt, 3);
      camera.position.set(cam.offX + cam.parX, cam.offY + cam.parY, R + cam.dist);
      camera.lookAt(cam.offX, cam.offY * 0.9, R * 0.3);
      sky.position.copy(camera.position);

      // Helix: rotate and lift so the card at s.scroll lands right in front of the camera.
      helix.rotation.y = -s.scroll * STEP_A;
      helix.position.y = s.scroll * STEP_Y;
      helix.rotation.z = s.vel * 0.04;
      if (!reduceMotion) column.rotation.y = time * 0.08;

      cards.forEach((c, i) => {
        const slot = s.order.indexOf(i);
        const sl = slot < 0 ? i : slot;
        const a = sl * STEP_A;
        const out = slot < 0 ? 2.4 : 1;
        const tx = Math.sin(a) * R * out;
        const tz = Math.cos(a) * R * out;
        const ty = -sl * STEP_Y + (reduceMotion ? 0 : Math.sin(time * 0.7 + i) * 0.05);
        const k = damp(dt, 4);
        const g = c.group;
        g.position.x += (tx - g.position.x) * k;
        g.position.y += (ty - g.position.y) * k;
        g.position.z += (tz - g.position.z) * k;
        c.ry += (a - c.ry) * k;

        // Tilt toward the cursor while hovered.
        const hovered = i === s.hovered || i === s.open;
        const tX = hovered ? -s.pointer.ny * 0.12 : 0;
        const tY = hovered ? s.pointer.nx * 0.16 : 0;
        c.tiltX += (tX - c.tiltX) * damp(dt, 5);
        c.tiltY += (tY - c.tiltY) * damp(dt, 5);
        g.rotation.set(c.tiltX, c.ry + c.tiltY, 0);

        const dSlot = Math.abs(sl - s.scroll);
        let alpha = slot < 0 ? 0 : 1 - smoothstep(2.4, 4.2, dSlot);
        if (s.mode === 'list' && slot >= 0) alpha = 1 - smoothstep(4, 7, dSlot);
        if (s.open >= 0 && i !== s.open) alpha *= 0.28;
        alpha *= s.intro;
        const dim = s.open >= 0 && i !== s.open ? 1 : s.about ? 0.6 : 0;
        c.alpha += (alpha - c.alpha) * damp(dt, 5);
        c.hover += ((hovered ? 1 : 0) - c.hover) * damp(dt, 5);
        c.u.uDim.value += (dim - c.u.uDim.value) * damp(dt, 5);
        c.u.uTime.value = time;
        c.u.uAlpha.value = c.alpha;
        c.u.uHover.value = c.hover;
        c.u.uVel.value = s.vel;
        c.u.uMouse.value.set(s.pointer.nx, s.pointer.ny);
        c.slabMat.opacity = 0.14 * c.alpha;
        g.visible = c.alpha > 0.003;
        // Decode a video only while its card can be seen.
        const show = c.alpha > 0.05;
        if (c.video && show !== c.playing) {
          c.playing = show;
          // Autoplay can be refused (e.g. iOS Low Power Mode): try again a bit later.
          if (show) c.video.play().catch(() => setTimeout(() => (c.playing = false), 3000));
          else c.video.pause();
        }
      });

      accent.lerp(accentTarget, damp(dt, 2.5));
      skyU.uA.value.copy(accent);
      skyU.uTime.value = time;
      // The band of the column in view (helix coordinates); its middle is the current card.
      const yView = -s.scroll * STEP_Y;
      core.update(reduceMotion ? 0 : time, accent, { yMin: yView - 14, yMax: yView + 14 });
      trail.update(dt, time, camera, s.pointer, accent, R + 0.4, s.started && !s.about && !reduceMotion);
      accentLight.color.copy(accent);
      dustU.uTime.value = time;
      dustU.uAlpha.value = s.intro * (s.open >= 0 ? 0.55 : 1);

      composer.render();
    },
  };
}
