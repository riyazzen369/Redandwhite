# Re-label the showroom render

The floor labels in `assets/img/lobby-*.jpg` are painted onto the render (not live text).
`generate.js` removes the original (mock) labels from `orig/*.jpg` and paints new names in the same glow style.

1. Edit the `LABELS` array at the top of `generate.js` (text and font size per frame).
2. `npm install` then `node generate.js`. Results go to `out/`.
3. Copy `out/lobby-far.jpg` and `out/lobby-near.jpg` into `assets/img/` and bump the `?v=` on the image URLs.

The frame screens (the interior photos inside each frame) are still the mock concept images; a new render with the real project photos is needed to replace those.
