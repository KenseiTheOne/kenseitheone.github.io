import { defineConfig } from 'vite';
import { projects, KINDS, GITHUB } from './src/projects.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Plain HTML copy of the project list inside <noscript>: crawlers and visitors without JavaScript
// see the same projects that the WebGL page draws on the canvas.
function staticList() {
  const items = projects.map((p) => {
    const links = [
      p.repo && `<a href="${GITHUB}/${esc(p.repo)}">GitHub</a>`,
      ...(p.links || []).map((l) => `<a href="${esc(l.url)}">${esc(l.label)}</a>`),
    ].filter(Boolean);
    return `<li id="${esc(p.id)}"><h2>${esc(p.title)}</h2><p>${esc(KINDS[p.kind] || p.kind)} · ${esc(p.year)}</p><p>${esc(p.desc)}</p>${links.length ? `<p>${links.join(' · ')}</p>` : ''}</li>`;
  });
  const style =
    '<style>html,body{overflow:auto}#loader,.hud,.side-filters,#caption,.progress,#cursor,#gl{display:none}' +
    '.static-list{position:relative;z-index:60;max-width:760px;margin:0 auto;padding:48px 24px;line-height:1.5}' +
    '.static-list li{margin:32px 0}.static-list a{text-decoration:underline}</style>';
  return `${style}<main class="static-list"><h1>Kensei — Work</h1><ul>${items.join('')}</ul></main>`;
}

// Content-Security-Policy for the built site. GitHub Pages can't send headers, so it goes in a meta tag.
// Only in the build: the dev server needs inline scripts and a websocket for hot reload.
// 'unsafe-inline' styles: the page sets CSS variables in style attributes.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

export default defineConfig({
  plugins: [
    {
      name: 'kensei-html',
      transformIndexHtml: {
        order: 'pre',
        handler(html, ctx) {
          html = html.replace('<!--PROJECTS-->', staticList());
          if (!ctx.server) html = html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
          return html;
        },
      },
    },
  ],
});
