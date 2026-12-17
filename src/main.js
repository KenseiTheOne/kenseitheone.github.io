import * as THREE from 'three';
import './fonts.js';
import { projects, KINDS, GITHUB } from './catalog.js';
import { createWorld } from './world.js';

const $ = (s) => document.querySelector(s);
const clamp = THREE.MathUtils.clamp;
const damp = (dt, speed) => 1 - Math.exp(-dt * speed);
const pad2 = (n) => String(n).padStart(2, '0');
// Everything that goes into innerHTML passes through here.
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// Without WebGL (disabled, blocked or a very old device) the site still works as a plain list.
const noWorld = { resize() {}, buildTitles() {}, setAccent() {}, pick: () => -1, update() {} };
let world = noWorld;
try {
  world = createWorld($('#gl'), projects, { reduceMotion });
} catch (err) {
  console.warn('WebGL is unavailable, showing the list view.', err);
  document.body.classList.add('no-gl');
}
const hasGL = world !== noWorld;
window.addEventListener('resize', () => world.resize());

// Scroll is measured in slots: 0 is the first visible project, 1 the next, and so on.
const state = {
  mode: 'gallery', // gallery | list
  order: projects.map((_, i) => i),
  scroll: -2.5,
  target: 0,
  vel: 0,
  active: -1,
  hovered: -1,
  open: -1,
  about: false,
  intro: 0,
  started: false,
  lastInput: 0,
  drag: null,
  pointer: { x: window.innerWidth / 2, y: window.innerHeight / 2, nx: 0, ny: 0, moved: false },
};

const slotOf = (i) => state.order.indexOf(i);
const maxSlot = () => state.order.length - 1;
function goToSlot(slot) {
  state.target = clamp(slot, 0, maxSlot());
  state.lastInput = performance.now();
}
const galleryInteractive = () => state.started && state.mode === 'gallery' && state.open < 0 && !state.about;

// ---------- Active project: caption, progress, accent ----------
function setActive(i) {
  state.active = i;
  const p = projects[i];
  $('#stack').innerHTML = p.stack.map((s, k) => `<span style="--d:${k * 60}ms">${esc(s)}</span>`).join('');
  const slot = slotOf(i);
  $('#idx').textContent = pad2(slot + 1);
  $('#total').textContent = pad2(state.order.length);
  $('#thumb').style.transform = `translateY(${(slot / Math.max(1, maxSlot())) * 100 * (state.order.length - 1)}%)`;
  $('#thumb').style.height = `${100 / state.order.length}%`;
  setAccent(p.palette[1]);
}
function setAccent(hex) {
  document.documentElement.style.setProperty('--accent', hex);
  world.setAccent(hex);
}

// ---------- Filters (built from the kinds that have projects, in KINDS order) ----------
const kinds = ['All', ...Object.keys(KINDS).filter((k) => projects.some((p) => p.kind === k))];
$('#filters').innerHTML = kinds
  .map((k) => {
    const n = k === 'All' ? projects.length : projects.filter((p) => p.kind === k).length;
    const label = k === 'All' ? 'All' : KINDS[k];
    return `<li><button data-filter="${esc(k)}" class="${k === 'All' ? 'active' : ''}">→ ${esc(label)}<sup>${n}</sup></button></li>`;
  })
  .join('');
$('#filters').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  document.querySelectorAll('#filters button').forEach((x) => x.classList.toggle('active', x === b));
  const f = b.dataset.filter;
  state.order = projects.map((_, i) => i).filter((i) => f === 'All' || projects[i].kind === f);
  state.active = -1;
  goToSlot(0);
  renderList();
});

// ---------- List view ----------
function renderList() {
  $('#list').innerHTML = state.order
    .map((i, n) => {
      const p = projects[i];
      return `<li style="--i:${n}"><button class="row" data-i="${i}">
        <span class="n">${pad2(n + 1)}</span>
        <span class="t">${esc(p.title)}</span>
        <span class="k">${esc(p.kind)}</span>
        <span class="y">${esc(p.year)}</span>
      </button></li>`;
    })
    .join('');
}
renderList();
const rowIndex = (e) => {
  const row = e.target.closest('.row');
  return row ? +row.dataset.i : -1;
};
// Hovering or focusing a row spins the helix to it.
$('#list').addEventListener('pointerover', (e) => rowIndex(e) >= 0 && goToSlot(slotOf(rowIndex(e))));
$('#list').addEventListener('focusin', (e) => rowIndex(e) >= 0 && goToSlot(slotOf(rowIndex(e))));
$('#list').addEventListener('click', (e) => rowIndex(e) >= 0 && openProject(rowIndex(e)));

// The list is focusable only while it is what you see: otherwise Tab would walk through
// invisible rows (and spin the helix) behind the gallery or an open panel.
function syncListInert() {
  $('#listWrap').inert = !(state.mode === 'list' && state.open < 0 && !state.about);
}
function setMode(mode) {
  state.mode = mode;
  syncListInert();
  document.body.classList.toggle('mode-list', mode === 'list');
  document.body.classList.toggle('mode-gallery', mode === 'gallery');
  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === mode));
}
document.querySelectorAll('[data-view]').forEach((b) =>
  b.addEventListener('click', () => {
    closeProject();
    toggleAbout(false);
    setMode(b.dataset.view);
  }),
);
if (!hasGL) setMode('list');
syncListInert();

// ---------- Panels: dialogs that take focus and give it back ----------
let returnFocus = null;
function restoreFocus() {
  let el = returnFocus;
  // The list may have been rebuilt meanwhile (a filter changed): find the same row again.
  if (el && !el.isConnected && el.dataset?.i) el = $(`#list .row[data-i="${el.dataset.i}"]`);
  el?.focus?.({ preventScroll: true });
  returnFocus = null;
}
function showPanel(el, on) {
  el.toggleAttribute('inert', !on);
  el.setAttribute('aria-hidden', String(!on));
  if (on) {
    if (!el.contains(document.activeElement)) returnFocus = document.activeElement;
    el.querySelector('.close').focus({ preventScroll: true });
  } else if (el.contains(document.activeElement) || document.activeElement === document.body) {
    restoreFocus();
  }
}

// ---------- Detail ----------
function neighbour(i, dir) {
  const slot = slotOf(i);
  return state.order[(slot + dir + state.order.length) % state.order.length];
}
function linkHtml(href, label) {
  return `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)} ↗</a>`;
}
function openProject(i) {
  if (slotOf(i) < 0) return;
  const wasOpen = state.open >= 0;
  state.open = i;
  goToSlot(slotOf(i)); // the helix spins to this card; the camera pans so it sits on the left
  const p = projects[i];
  $('#dKind').textContent = p.kind;
  $('#dYear').textContent = p.year;
  $('#dTitle').textContent = p.title;
  $('#dDesc').textContent = p.desc;
  $('#dStack').innerHTML = p.stack.map((s) => `<span>${esc(s)}</span>`).join('');
  const links = [];
  if (p.repo) links.push(linkHtml(`${GITHUB}/${encodeURIComponent(p.repo)}`, 'GitHub'));
  // Only public repos get a GitHub link; private projects show their other links (store, bot) or none.
  for (const l of p.links) links.push(linkHtml(l.url, l.label));
  $('#dLinks').innerHTML = links.join('');
  $('#dPrevName').textContent = projects[neighbour(i, -1)].title;
  $('#dNextName').textContent = projects[neighbour(i, 1)].title;
  // Restart the panel's entrance animation on every switch.
  const inner = $('#detail .detail-inner');
  inner.classList.remove('swap');
  void inner.offsetWidth;
  inner.classList.add('swap');
  setAccent(p.palette[1]);
  document.body.classList.add('is-open');
  if (!wasOpen) showPanel($('#detail'), true);
  syncListInert();
  // Every project has its own link: kenseitheone.github.io/#kensei-ecs
  history.replaceState(null, '', `#${p.id}`);
}
function closeProject() {
  if (state.open < 0) return;
  state.open = -1;
  document.body.classList.remove('is-open');
  syncListInert(); // before focus goes back, it may go to a list row
  showPanel($('#detail'), false);
  history.replaceState(null, '', location.pathname + location.search);
}
$('#dPrev').addEventListener('click', () => openProject(neighbour(state.open, -1)));
$('#dNext').addEventListener('click', () => openProject(neighbour(state.open, 1)));

function toggleAbout(on) {
  if (state.about === on) return;
  state.about = on;
  document.body.classList.toggle('is-about', on);
  if (!on) syncListInert();
  showPanel($('#about'), on);
  if (on) syncListInert();
}
$('#aboutBtn').addEventListener('click', () => {
  closeProject();
  toggleAbout(true);
});
document.querySelectorAll('[data-close]').forEach((b) =>
  b.addEventListener('click', () => (state.about ? toggleAbout(false) : closeProject())),
);

// Email shows up only on click (and becomes a normal mailto link then).
document.querySelectorAll('.reveal-email').forEach((btn) =>
  btn.addEventListener('click', () => {
    const addr = `${btn.dataset.user}@${btn.dataset.host}`;
    const a = document.createElement('a');
    a.href = `mailto:${addr}`;
    a.textContent = addr;
    btn.replaceWith(a);
    a.focus({ preventScroll: true });
  }),
);

function openFromHash() {
  let id;
  try {
    id = decodeURIComponent(location.hash.slice(1));
  } catch {
    return; // a malformed link like #%E0%A4%A
  }
  const i = projects.findIndex((p) => p.id === id);
  if (i < 0) return;
  // A filter may hide it: show everything first.
  if (slotOf(i) < 0) $('#filters [data-filter="All"]').click();
  toggleAbout(false);
  openProject(i);
}
window.addEventListener('hashchange', openFromHash);

// ---------- Input ----------
const cursorEl = $('#cursor');
function setPointer(e) {
  const pt = state.pointer;
  pt.x = e.clientX;
  pt.y = e.clientY;
  pt.nx = (e.clientX / window.innerWidth) * 2 - 1;
  pt.ny = -(e.clientY / window.innerHeight) * 2 + 1;
}
// ---------- Scroll (or swipe) to close an open project ----------
// A deliberate scroll closes the panel, like on the reference site; the hint under the panel fills up
// as you scroll. After closing, the rest of the gesture (trackpad inertia) is swallowed, so the helix
// doesn't jump to another card.
const CLOSE_AT = 160; // px of wheel travel
const close = { sum: 0, last: 0, muteUntil: 0, timer: 0 };
const canScroll = (el, d) => (d > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0);
function setCloseProgress(k) {
  $('#detail').style.setProperty('--close', k.toFixed(3));
}
function closeByGesture() {
  closeProject();
  setCloseProgress(0);
  close.sum = 0;
  close.muteUntil = performance.now() + 450;
}

window.addEventListener(
  'wheel',
  (e) => {
    const now = performance.now();
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (now < close.muteUntil) {
      // Still the same gesture: keep muting until the wheel goes quiet for a moment.
      close.muteUntil = now + 250;
      e.preventDefault();
      return;
    }
    if (state.open >= 0) {
      const panel = $('#detail');
      // A long description scrolls first; closing starts at its edge.
      if (panel.contains(e.target) && canScroll(panel, d)) return;
      e.preventDefault();
      if (now - close.last > 400) close.sum = 0; // a new gesture starts from zero
      close.last = now;
      close.sum += Math.abs(d);
      setCloseProgress(Math.min(1, close.sum / CLOSE_AT));
      if (close.sum >= CLOSE_AT) closeByGesture();
      // A scroll that stops short lets the hint line drain back.
      clearTimeout(close.timer);
      close.timer = setTimeout(() => state.open >= 0 && setCloseProgress(0), 450);
      return;
    }
    if (!galleryInteractive()) return;
    e.preventDefault();
    state.target = clamp(state.target + d * 0.0018, -0.35, maxSlot() + 0.35);
    state.lastInput = performance.now();
  },
  { passive: false },
);

// Touch: a vertical swipe on the scene (outside the panel) closes the project.
let swipe = null;
window.addEventListener('pointerdown', (e) => {
  if (state.open >= 0 && e.pointerType === 'touch' && !$('#detail').contains(e.target)) swipe = { y: e.clientY };
});
window.addEventListener('pointermove', (e) => {
  if (!swipe) return;
  const k = Math.min(1, Math.abs(e.clientY - swipe.y) / 90);
  setCloseProgress(k);
  if (k >= 1) {
    swipe = null;
    closeByGesture();
  }
});
const endSwipe = () => {
  if (swipe) setCloseProgress(0);
  swipe = null;
};
window.addEventListener('pointerup', endSwipe);
window.addEventListener('pointercancel', endSwipe);

window.addEventListener('pointerdown', (e) => {
  if (!galleryInteractive() || e.target.closest('button, a')) return;
  // Pick the card under the pointer now. On touch there is no hover before the tap,
  // so the last known position would be the previous touch (or the screen centre).
  setPointer(e);
  state.drag = { x: e.clientX, y: e.clientY, start: state.target, moved: 0, hit: world.pick(state.pointer.nx, state.pointer.ny) };
});
window.addEventListener('pointermove', (e) => {
  setPointer(e);
  // Move the cursor right in the event, not in the render loop, so it never waits for a WebGL frame.
  cursorEl.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
  cursorEl.classList.add('is-live');
  state.pointer.moved = true;
  const d = state.drag;
  if (!d) return;
  // The button was released outside the window: we never got pointerup, so end the drag here.
  if (e.pointerType === 'mouse' && e.buttons === 0) return (state.drag = null);
  const dx = d.x - e.clientX;
  const dy = d.y - e.clientY;
  d.moved = Math.max(d.moved, Math.hypot(dx, dy));
  const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
  state.target = clamp(d.start + delta * 0.006, -0.35, maxSlot() + 0.35);
  state.lastInput = performance.now();
});
// Stop the spark trail when the pointer leaves, so re-entering doesn't draw a streak across the screen.
document.documentElement.addEventListener('pointerleave', () => (state.pointer.moved = false));
window.addEventListener('pointercancel', () => (state.drag = null));
window.addEventListener('pointerup', () => {
  const d = state.drag;
  state.drag = null;
  if (!d || d.moved > 6 || d.hit < 0) return;
  if (d.hit === state.active) openProject(d.hit);
  else goToSlot(slotOf(d.hit));
});

window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (e.key === 'Escape') return state.about ? toggleAbout(false) : closeProject();
  const next = e.key === 'ArrowRight' || e.key === 'ArrowDown';
  const prev = e.key === 'ArrowLeft' || e.key === 'ArrowUp';
  if (state.open >= 0) {
    if (next) openProject(neighbour(state.open, 1));
    if (prev) openProject(neighbour(state.open, -1));
    return;
  }
  if (!galleryInteractive()) return;
  const slot = Math.round(state.target);
  if (next) goToSlot(slot + 1);
  if (prev) goToSlot(slot - 1);
  // Enter on a focused button or link belongs to that control, not to the gallery.
  if (e.key === 'Enter' && state.active >= 0 && !e.target.closest?.('button, a')) openProject(state.active);
});

// ---------- Frame loop ----------
const clock = new THREE.Clock();
const cursorLabel = cursorEl.querySelector('span');
let cursorMode = '';

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  if (state.started) state.intro = reduceMotion ? 1 : state.intro + (1 - state.intro) * damp(dt, 1.6);

  // Snap to the nearest card once input stops.
  if (state.started && !state.drag && performance.now() - state.lastInput > 180) {
    state.target = clamp(Math.round(state.target), 0, maxSlot());
  }
  const prev = state.scroll;
  state.scroll += (state.target - state.scroll) * (reduceMotion && state.started ? 1 : damp(dt, state.started ? 5 : 0));
  const v = (state.scroll - prev) / Math.max(dt, 1e-3);
  state.vel += (clamp(v * 0.35, -1, 1) - state.vel) * damp(dt, 6);

  const slot = clamp(Math.round(state.scroll), 0, maxSlot());
  if (state.order[slot] !== state.active) setActive(state.order[slot]);

  const dragging = !!(state.drag && state.drag.moved > 6);
  state.hovered = galleryInteractive() && !dragging ? world.pick(state.pointer.nx, state.pointer.ny) : -1;
  world.update(dt, time, state);

  // Touch the cursor's DOM only when its look changes.
  const mode = dragging ? 'drag' : state.hovered < 0 ? '' : state.hovered === state.active ? 'Open' : 'Go';
  if (mode !== cursorMode) {
    cursorMode = mode;
    cursorEl.classList.toggle('is-view', mode === 'Open' || mode === 'Go');
    cursorEl.classList.toggle('is-drag', mode === 'drag');
    if (mode === 'Open' || mode === 'Go') cursorLabel.textContent = mode;
  }

  requestAnimationFrame(frame);
}
if (hasGL) requestAnimationFrame(frame);

// ---------- Loader ----------
// Card titles are drawn with the web fonts, so wait for them, but never longer than 2.5 s.
const fontsReady = Promise.race([
  Promise.all([document.fonts.load('600 100px Unbounded'), document.fonts.load('500 30px "JetBrains Mono"')]).catch(() => {}),
  new Promise((r) => setTimeout(r, 2500)),
]);
const t0 = performance.now();
let fontsDone = false;
fontsReady.then(() => {
  world.buildTitles();
  fontsDone = true;
});
(function tick() {
  const p = reduceMotion ? 1 : Math.min(1, (performance.now() - t0) / 1400);
  const e = 1 - Math.pow(1 - p, 3);
  $('#loaderCount').textContent = pad2(Math.min(99, Math.round(e * 100)));
  document.documentElement.style.setProperty('--load', e);
  if (p < 1 || !fontsDone) return requestAnimationFrame(tick);
  $('#loader').classList.add('done');
  document.body.classList.add('ready');
  state.started = true;
  state.lastInput = performance.now() + 400;
  if (!hasGL) state.active < 0 && setActive(state.order[0]);
  openFromHash();
})();
