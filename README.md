# The Red and White Design Studio: website (draft)

A bright showroom landing page. **Mayla**, the studio's guide, walks toward you down a crimson-ceilinged hall, turns, and leads you to the end of the showroom; tap any of the six velvet frames to open that project's cinematic walkthrough. Static site, no build tools needed to host (plain HTML, CSS, JS; Three.js is vendored).

## Run / edit
- All content lives in **`assets/js/data.js`**. After editing run `node build.mjs` to regenerate every HTML page.
- Preview: serve this folder with any static server and open `index.html`.
- Deployed on Vercel (`vercel.json` copies the site into `public/`).

## How the lobby works
- `assets/img/lobby-far.jpg` is the supplied bright render, lifted into 3D with a depth model of the hall (`assets/js/lobby3d.js`).
- **Mayla** is a separate animated character standing in that 3D space: cut-outs of the two supplied photos (`mayla-front.webp`, `mayla-back.webp`) with a procedural catwalk (hip sway, counter-swaying shoulders, bob, alternating foot lift, swaying hem, flowing hair). She is a 2.5D character built from photos, not a rigged 3D scan. To use a true rigged model later, export a GLB with a walk animation and load it with Three.js `GLTFLoader` in place of the sprite.
- Movement is continuous (drag, scroll, keys, scrubber, Auto-walk); phones can use the gyroscope (needs https).
- No WebGL? `assets/js/lobby.js` shows the render with tap areas and a static Mayla.

## What is a placeholder (flagged in the UI with TBC / PHOTO NEEDED)
- Project photos, place, area, year, scope, materials, stories (all TBC).
- Logo (text wordmark for now), exact brand red, phone, email, WhatsApp, address, map, bio.
- The contact form is a **front-end demo**: nothing is sent (`config.formEndpoint` is blank).
- The six screens inside the velvet frames in the render are concept photos. Replace the render with one showing the real projects before going public.

## Re-label / re-clean the render
`tools/relabel` removes the baked-in gold text and the baked-in guide from the supplied render and paints the real project names on the floor. See its README.

## Open decisions
Brand red, languages (English only for now), form delivery, WhatsApp number, domain and hosting, analytics and consent.
