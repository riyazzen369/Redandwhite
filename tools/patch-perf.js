// one-off patch: mobile performance. Run from the project root.
const fs = require('fs');
const edit = (file, pairs) => {
  let s = fs.readFileSync(file, 'utf8');
  for (const [a, b] of pairs) { if (!s.includes(a)) throw new Error(file + ' missing: ' + a.slice(0, 80)); s = s.replace(a, () => b); }
  fs.writeFileSync(file, s);
};

// ---- hall3d.js: the floor mirror can reuse its last picture on in-between frames
edit('assets/js/hall3d.js', [
  [`const mirror = { on: true, scale: 0.5 };`, `const mirror = { on: true, scale: 0.5, every: 1, _n: 0, ready: false };`],
  [`    floorMat.uniforms.uMix.value = 1;
    mcam.projectionMatrix.copy(camera.projectionMatrix);`, `    floorMat.uniforms.uMix.value = 1;
    if (mirror.every > 1 && mirror.ready && (++mirror._n % mirror.every) !== 0) return;      // in-between frames reuse the last reflection (its matrix stays with it)
    mirror.ready = true;
    mcam.projectionMatrix.copy(camera.projectionMatrix);`],
]);

// ---- lobby3d.js
edit('assets/js/lobby3d.js', [
  // anisotropy: lighter on phones
  [`const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());`, `const aniso = Math.min(innerWidth < 700 ? 4 : 8, renderer.capabilities.getMaxAnisotropy());`],
  // quality tiers
  [`  let qAvg = 0.016, qN = 0;`, `  let qAvg = 0.016, qN = 0, qTier = -1, qDegraded = false;
  const isPhone = () => W_ < 700 || W_ < H_;
  const DPR_TIERS = { phone: [1.5, 1.25, 1.1, 1.0], desk: [2, 1.5, 1.25, 1.0] };
  const dprFor = () => Math.min(window.devicePixelRatio || 1, (isPhone() ? DPR_TIERS.phone : DPR_TIERS.desk)[Math.max(0, qTier)]);
  // adaptive quality: 0 = best, 1 = reflection every 2nd frame, 2 = + lower resolution, 3 = no reflection, lowest resolution. Phones start at 1 and move up if they are fast.
  function applyTier(t) {
    qTier = clamp(t, 0, 3);
    if (hall) { hall.mirror.every = qTier >= 1 ? 2 : 1; hall.mirror.on = qTier < 3; }
    renderer.setPixelRatio(dprFor()); renderer.setSize(W_, H_, false);
    if (hall) hall.mirror.size(renderer.domElement.width, renderer.domElement.height);
    qAvg = 0.02; qN = 0;
  }`],
  [`    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, W_ < 700 ? 1.5 : 2)); renderer.setSize(W_, H_, false);
    if (hall) { hall.mirror.scale = W_ < 700 ? 0.4 : 0.5; hall.mirror.size(renderer.domElement.width, renderer.domElement.height); }`,
   `    if (qTier < 0) { qTier = isPhone() ? 1 : 0; if (hall) { hall.mirror.every = qTier >= 1 ? 2 : 1; } }
    renderer.setPixelRatio(dprFor()); renderer.setSize(W_, H_, false);
    if (hall) { hall.mirror.scale = W_ < 700 ? 0.4 : 0.5; hall.mirror.size(renderer.domElement.width, renderer.domElement.height); }`],
  [`    if (hall && hall.mirror.on) { qAvg += (dt - qAvg) * 0.04; if (++qN > 150 && qAvg > 0.034) { hall.mirror.on = false; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25)); renderer.setSize(W_, H_, false); } }`,
   `    if (hall && seq.phase !== 'doors') {          // watch the real frame time and keep the experience smooth
      qAvg += (dt - qAvg) * 0.05; qN++;
      if (qN > 40 && qN % 20 === 0) {
        if (qAvg > 0.030 && qTier < 3) { qDegraded = true; applyTier(qTier + 1); }
        else if (!qDegraded && qAvg < 0.0175 && qN > 150 && qTier > 0) applyTier(qTier - 1);      // a fast phone earns the full-quality reflection
      }
    }`],
  // asynchronous shader compile before Layla appears
  [`.then((g) => { gm = g; glbState = 'ready'; wake(); })`, `.then(async (g) => { try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) {} gm = g; glbState = 'ready'; wake(); })`],
  // fallback pictures only when they are needed
  [`  if (/[?&]puppet=1/.test(location.search) || wantPlate) { glbState = 'failed'; loadPuppet(); }`, `  const needPlate = () => document.querySelectorAll('img[data-src]').forEach((i) => { i.src = i.dataset.src; });
  if (!hall || wantPlate) needPlate();
  if (/[?&]puppet=1/.test(location.search) || wantPlate) { glbState = 'failed'; loadPuppet(); }`],
  // film poster only when the film is opened
  [`function openFilm() { if (!film) return; hidePop(); film.hidden = false; if (!filmv.src) filmv.src = base + 'assets/media/layla-welcome.mp4?v=1';`,
   `function openFilm() { if (!film) return; hidePop(); film.hidden = false; if (!filmv.getAttribute('poster')) filmv.setAttribute('poster', base + 'assets/img/layla-film-poster.jpg'); if (!filmv.src) filmv.src = base + 'assets/media/layla-welcome.mp4?v=1';`],
  // debug handle
  [`window.RWLobby = { get gm() { return gm; },`, `window.RWLobby = { get gm() { return gm; }, get renderer() { return renderer; }, get scene() { return scene; }, get tier() { return qTier; },`],
]);

// ---- build.mjs: no up-front download of the fallback picture or the film poster
edit('build.mjs', [
  [`src="assets/img/lobby-far.jpg?v=4" width="2400"`, `data-src="assets/img/lobby-far.jpg?v=4" width="2400"`],
  [`poster="assets/img/layla-film-poster.jpg"`, ``],
]);
console.log('patched');
