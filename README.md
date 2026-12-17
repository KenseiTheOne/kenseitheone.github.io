# Kensei — Work

Portfolio of my games, tools and libraries: a WebGL spiral of glass cards around a tower of chrome cubes, built with Three.js and Vite.

Live: https://kenseitheone.github.io/ · every project has its own link, e.g. https://kenseitheone.github.io/#kensei-ecs

## Develop

```sh
npm install
npm run dev      # checks src/projects.js, then starts the dev server
npm run check    # only the check
npm run build    # check + production build into dist/
```

## Add a project

1. **Cover** (optional, but a card looks best with one): put it in `public/covers/`.
   - Image: **16:10** (1600×1000), JPG, under 400 KB. Another aspect ratio fails the check, because the card would stretch it.
   - Video (optional, plays over the cover while the card is in view): H.264 MP4, no sound, up to 1280×800, a 4–12 s loop, under 4 MB.
   - Without a cover the card shows generated art in the project's `palette` and `pattern`.
2. **Entry**: copy this into `src/projects.js`. The position in the array is the position on the spiral and in the list.

   ```js
   {
     id: 'my-game',                    // kebab-case; also the link: /#my-game
     cover: 'covers/my-game.jpg',      // optional
     video: 'covers/my-game.mp4',      // optional
     title: 'My Game',                 // up to ~26 characters reads best on the card
     kind: 'Game',                     // a key of KINDS at the top of projects.js (add new kinds there)
     year: 2026,
     stack: ['Unity', 'C#'],           // optional, up to 6 tags
     desc: 'One or two sentences about what it is and why it is interesting.',
     repo: 'my-game',                  // public repo name under github.com/KenseiTheOne; null if private (then no GitHub link)
     links: [{ label: 'Play', url: 'https://…' }], // optional, https only
     palette: ['#0b0c14', '#7d8cff', '#e6e9ff'],   // background, main (accent), highlight
     pattern: 0,                       // art without a cover: 0 flow, 1 cells, 2 rings, 3 dots, 4 stripes
   },
   ```
3. Run `npm run dev` and look at the card. The check prints errors (missing or wrong fields, missing files, wrong cover size) and warnings (heavy files, long titles). The same check runs in the deploy, so a broken entry never goes live.
4. Commit and push to `main`: the site redeploys in about a minute.

### Preparing covers with ffmpeg

```sh
# Any image or video frame → 1600×1000 JPG (crops the centre to 16:10)
ffmpeg -i source.png -vf "scale=1600:1000:force_original_aspect_ratio=increase,crop=1600:1000" -q:v 4 public/covers/my-game.jpg

# Gameplay recording → 8 s silent loop, 1024×640, ~2 MB (start at 0:12)
ffmpeg -ss 12 -t 8 -i capture.mp4 -an \
  -vf "scale=1024:640:force_original_aspect_ratio=increase,crop=1024:640,fps=30" \
  -c:v libx264 -preset slow -crf 28 -pix_fmt yuv420p -movflags +faststart public/covers/my-game.mp4
```

## How it is built

- `src/projects.js`: the content and the allowed kinds. `src/validate.js` checks it; `scripts/check-projects.mjs` adds the file checks and runs before `dev` and `build`.
- `src/catalog.js`: fills optional fields, so the page never crashes on a slip in the data.
- `src/main.js`: UI state, input, list, detail and info panels, links per project.
- `src/world.js`: the Three.js scene (helix, cards, dust, post-processing). `src/cores.js` is the central tower of cubes (it bursts open around the card in view), `src/trail.js` the cursor sparks, `src/shaders.js` the GLSL.
- `vite.config.js`: puts a plain-HTML copy of the project list into `<noscript>` and adds the Content-Security-Policy to the build.
- Without WebGL the site shows the list view; with "reduce motion" turned on in the OS the scene stays still.

## Deploy

Every push to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/deploy.yml`).
`public/app-ads.txt` must stay at the site root: AdMob verifies the CAT-ASTROPHE app through it.
