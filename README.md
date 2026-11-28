# The Red and White Design Studio: website (draft)

Crimson showroom landing page: a guide in red walks you through the hall; tap any of six frames to open that project's cinematic walkthrough. Static site, no build tools needed to host (plain HTML, CSS, JS).

## Run / edit
- All content lives in **`assets/js/data.js`**. After editing run `node build.mjs` to regenerate every HTML page.
- Preview: serve this folder with any static server and open `index.html`.

## What is a placeholder (flagged in the UI with TBC / PHOTO NEEDED)
- Project photos, place, area, year, scope, materials, stories (all TBC).
- Logo (text wordmark for now), exact brand red, phone, email, WhatsApp, address, map, bio.
- The contact form is a **front-end demo**: nothing is sent (`config.formEndpoint` is blank).
- WhatsApp button shows a notice until `studio.whatsapp` is set.

## Important: the lobby render is a concept
`assets/img/lobby-far.jpg` and `lobby-near.jpg` are the supplied concept render (two frames of the guide walking in). They still contain **mock** text (studio "Eliana Moretti", frame labels such as "Private Residence, San Francisco") and mock screen photos. Replace these two images (same 3:2 ratio) with a render showing the real projects before going public, then re-check the tap-area rectangles in `assets/js/lobby.js` (`FRAMES`).

## Pairing (assumed, not confirmed)
Left frames = commercial, right = homes; one of each per stop. Edit `FRAMES` in `lobby.js` to change which project each frame opens.

## Open decisions
Brand red, languages (English only for now), form delivery, WhatsApp number, domain and hosting, analytics and consent.
