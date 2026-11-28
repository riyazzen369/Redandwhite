# Prepare the showroom render

`assets/img/lobby-far.jpg` is made from the supplied render (`norm/far.jpg`, normalised to 2400x1016).
`generate.js`:
1. removes the baked-in gold/cream UI text (tagline, counter, "explore" link) and the six mock floor labels,
2. removes the small baked-in guide (Mayla is a separate animated character now),
3. paints the real project names on the floor (crimson letters with a charcoal glowing border).

## Use
1. Put the render (any size) in `norm/` after running `node normalise.js` (it reads `orig2/near.jpg` + `orig2/far.jpg`, or edit it for one file).
2. Edit `NAMES` / `PLATES` at the top of `generate.js` (label positions, text boxes).
3. `npm install` then `node generate.js`. Output goes to `out2/`; copy `lobby-far.jpg` into `assets/img/` and bump the `?v=` on its URLs.

`crop.js` helps to inspect results. The frame screens (interior photos inside each velvet frame) are still the concept images.
