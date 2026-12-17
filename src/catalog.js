import { projects as raw, KINDS, GITHUB } from './projects.js';
import { validateProjects } from './validate.js';

// The project list as the page uses it: optional fields filled in, so a slip in projects.js
// shows up as a dev warning (and fails `npm run build`) instead of crashing the page.

const HEX = /^#[0-9a-f]{6}$/i;
const FALLBACK_PALETTE = ['#0b0c14', '#7d8cff', '#e6e9ff'];

if (import.meta.env.DEV) {
  const { errors, warnings } = validateProjects(raw, KINDS);
  for (const m of errors) console.error(`[projects] ${m}`);
  for (const m of warnings) console.warn(`[projects] ${m}`);
}

export { KINDS, GITHUB };

export const projects = raw.map((p, i) => ({
  ...p,
  id: p.id || `project-${i + 1}`,
  title: String(p.title ?? 'Untitled'),
  kind: p.kind in KINDS ? p.kind : Object.keys(KINDS)[0],
  stack: Array.isArray(p.stack) ? p.stack : [],
  links: Array.isArray(p.links) ? p.links.filter((l) => l && typeof l.url === 'string' && l.url.startsWith('https://')) : [],
  repo: typeof p.repo === 'string' && p.repo && !p.repo.includes('/') ? p.repo : null,
  palette: Array.isArray(p.palette) && p.palette.length === 3 && p.palette.every((c) => HEX.test(c)) ? p.palette : FALLBACK_PALETTE,
  pattern: Number.isInteger(p.pattern) && p.pattern >= 0 && p.pattern <= 4 ? p.pattern : i % 5,
}));
