import * as THREE from 'three';

// Draws a project's label and title into a white-on-black mask for the card shader.
// The caption sits in the bottom-left corner, so the cover above it stays clean.
// Returns the texture and `band`: how much of the card height (from the bottom) the caption takes.
// Layout is in 1536x960 units; the canvas itself is 2/3 of that (1024x640, 2.6 MB of GPU memory
// per card with mipmaps instead of 5.9 MB), which is still sharper than the card ever gets on screen.
const SCALE = 2 / 3;
export function makeTitleTexture(p, renderer) {
  const W = 1536;
  const H = 960;
  const PAD_X = 84;
  const PAD_BOTTOM = 72;
  const c = document.createElement('canvas');
  c.width = Math.round(W * SCALE);
  c.height = Math.round(H * SCALE);
  const g = c.getContext('2d');
  g.scale(SCALE, SCALE);
  g.fillStyle = '#000';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';

  const title = p.title.toUpperCase();
  const maxW = W - PAD_X * 2 - 120; // leave room for the arrow on the right
  let size = 108;
  const setFont = () => (g.font = `600 ${size}px Unbounded, sans-serif`);
  setFont();

  // Prefer one line: shrink down to 76px first, so the caption strip stays low.
  while (g.measureText(title).width > maxW && size > 76) {
    size -= 4;
    setFont();
  }
  // Still too wide: go back to full size and split into two balanced lines.
  let lines = [title];
  if (g.measureText(title).width > maxW && title.includes(' ')) {
    size = 104;
    setFont();
    const words = title.split(' ');
    let best = null;
    for (let k = 1; k < words.length; k++) {
      const a = words.slice(0, k).join(' ');
      const b = words.slice(k).join(' ');
      const m = Math.max(g.measureText(a).width, g.measureText(b).width);
      if (!best || m < best.m) best = { a, b, m };
    }
    lines = [best.a, best.b];
  }
  const widest = () => Math.max(...lines.map((l) => g.measureText(l).width));
  while (widest() > maxW && size > 56) {
    size -= 4;
    setFont();
  }

  // Lay out bottom-up: last title line on the baseline, the label above the first line.
  const lh = size * 1.02;
  const baseline = H - PAD_BOTTOM;
  if ('letterSpacing' in g) g.letterSpacing = '-2px';
  lines.forEach((l, k) => g.fillText(l, PAD_X, baseline - (lines.length - 1 - k) * lh));
  const titleTop = baseline - (lines.length - 1) * lh - size * 0.8;

  g.font = '500 30px "JetBrains Mono", monospace';
  if ('letterSpacing' in g) g.letterSpacing = '7px';
  g.globalAlpha = 0.7;
  const labelY = titleTop - 34;
  g.fillText(`${p.kind} · ${p.year}`.toUpperCase(), PAD_X, labelY);

  // Arrow in the bottom-right corner, on the title's baseline.
  g.globalAlpha = 0.9;
  g.font = '400 84px "Inter Tight", sans-serif';
  if ('letterSpacing' in g) g.letterSpacing = '0px';
  g.textAlign = 'right';
  g.fillText('↗', W - PAD_X, baseline);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const band = (H - labelY + 30 + 56) / H; // caption height plus some breathing room
  return { tex, band };
}
