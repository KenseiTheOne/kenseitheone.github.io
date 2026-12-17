// Checks the project list for mistakes that would break the page or look wrong.
// Pure (no browser or Node APIs), so both the site (in dev) and scripts/check-projects.mjs use it.
// Returns { errors, warnings }: arrays of "project-id: message" strings.

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const REQUIRED = ['id', 'title', 'kind', 'year', 'desc', 'palette'];
const KNOWN = new Set([...REQUIRED, 'cover', 'video', 'stack', 'repo', 'links', 'pattern']);

export function validateProjects(projects, kinds) {
  const errors = [];
  const warnings = [];
  const ids = new Set();

  if (!Array.isArray(projects) || projects.length === 0) {
    errors.push('projects: the list is empty');
    return { errors, warnings };
  }

  projects.forEach((p, n) => {
    const who = (p && typeof p.id === 'string' && p.id) || `#${n + 1}`;
    const err = (m) => errors.push(`${who}: ${m}`);
    const warn = (m) => warnings.push(`${who}: ${m}`);

    for (const f of REQUIRED) if (p[f] === undefined || p[f] === '') err(`missing required field "${f}"`);
    for (const f of Object.keys(p)) if (!KNOWN.has(f)) warn(`unknown field "${f}" (typo?)`);

    if (typeof p.id === 'string') {
      if (!ID.test(p.id)) err(`id "${p.id}" must be kebab-case: lowercase letters, digits and dashes`);
      if (ids.has(p.id)) err(`duplicate id "${p.id}"`);
      ids.add(p.id);
    }
    if (p.kind !== undefined && !(p.kind in kinds)) {
      err(`kind "${p.kind}" is not one of ${Object.keys(kinds).join(', ')} (add it to KINDS first)`);
    }
    if (p.year !== undefined && !(Number.isInteger(p.year) && p.year > 1990 && p.year < 2100)) err(`year must be a number like 2026`);

    if (p.palette !== undefined) {
      if (!Array.isArray(p.palette) || p.palette.length !== 3 || !p.palette.every((c) => HEX.test(c))) {
        err('palette must be three colours like ["#140703", "#ff4d1a", "#ffd88a"]');
      }
    }
    if (p.pattern !== undefined && !(Number.isInteger(p.pattern) && p.pattern >= 0 && p.pattern <= 4)) {
      err('pattern must be a whole number from 0 to 4');
    }
    if (p.stack !== undefined && !(Array.isArray(p.stack) && p.stack.every((s) => typeof s === 'string'))) {
      err('stack must be a list of strings');
    } else if (p.stack && p.stack.length > 6) warn(`${p.stack.length} stack tags; more than 6 crowd the caption`);

    if (p.repo !== undefined && p.repo !== null) {
      if (typeof p.repo !== 'string' || p.repo.includes('/')) err('repo is the bare repository name (no URL, no owner), or null');
    }
    if (p.links !== undefined) {
      if (!Array.isArray(p.links)) err('links must be a list of { label, url }');
      else {
        p.links.forEach((l, k) => {
          if (!l || typeof l.label !== 'string' || !l.label) err(`links[${k}] has no label`);
          if (!l || typeof l.url !== 'string' || !l.url.startsWith('https://')) err(`links[${k}].url must start with https://`);
        });
      }
    }

    for (const f of ['cover', 'video']) {
      if (p[f] === undefined) continue;
      if (typeof p[f] !== 'string' || p[f].startsWith('/') || !p[f].startsWith('covers/')) {
        err(`${f} must be a path inside public/, like "covers/${p.id || 'name'}.${f === 'cover' ? 'jpg' : 'mp4'}"`);
      }
    }
    if (p.video !== undefined && p.cover === undefined) warn('video without a cover: the card shows shader art until the video can play');

    if (typeof p.title === 'string') {
      const longest = Math.max(...p.title.split(/\s+/).map((w) => w.length));
      if (p.title.length > 26) warn(`title is ${p.title.length} characters; it will be set small on the card (26 or less reads best)`);
      if (longest > 14) warn(`the word of ${longest} letters in the title may not fit the card on one line`);
    }
  });

  return { errors, warnings };
}
