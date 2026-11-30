// one-off patch: adds the photoreal cut-out Layla (default) next to the 3D one. Run from the project root: node tools/patch-photo-layla.js
const fs = require('fs');
let s = fs.readFileSync('assets/js/lobby3d.js', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 70)); s = s.replace(a, () => b); };

rep(`  /* ---------- state ---------- */`, `  /* ---------- PHOTO LAYLA: the photoreal brand ambassador (cut out of the studio's own photos) stands on the same red hoverboard.
     She uses the same ride / lean / board / glide code as the 3D model, so the opening, the tour and the controls work unchanged. ---------- */
  async function loadPhotoLayla() {
    const tex = (n) => new Promise((res, rej) => loader.load(base + 'assets/img/' + n + '?v=1', (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = aniso; res(t); }, undefined, rej));
    const [tf, tb] = await Promise.all([tex('layla-front.webp'), tex('layla-back.webp')]);
    const U = MAYLA_H / 1.7, board = buildHoverboard(U), DECK = board.deck * U;
    const PH = MAYLA_H * 1.05;                                      // hat top to heel, a touch taller than the 3D figure because of the heels and hat
    const mk = (t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, color: 0xf2ece6 });
    const sides = { front: { mat: mk(tf), aspect: 481 / 1250 }, back: { mat: mk(tb), aspect: 397 / 1250 } };
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);      // pivot at the feet
    const sprite = new THREE.Mesh(geo, sides.front.mat); sprite.renderOrder = 3; sprite.frustumCulled = false;
    const holder = new THREE.Group(); holder.add(sprite);
    const ride = new THREE.Group(), lean = new THREE.Group(); ride.add(lean); lean.add(board.group, holder); holder.position.y = DECK; scene.add(ride);
    const g = { ride, lean, board, holder, sprite, sp: 0, pitch: 0, lastZ: M.z, yaw: 0, photo: true };
    g.step = (dt, spd) => {
      g.sp += (spd - g.sp) * Math.min(1, dt * 7);
      ride.position.set(0, FLOORY, -M.z);
      const shown = M.pivot < 0.5 ? M.fromSide : M.side, s = sides[shown];
      if (sprite.material !== s.mat) sprite.material = s.mat;
      const flipW = Math.max(0.1, Math.abs(Math.cos(M.pivot * Math.PI)));                // the quick narrowing swap is her turn
      const yawT = (tour.on && tour.yaw != null) ? tour.yaw * 0.42 : 0;                  // during the tour she turns toward the frame she describes
      g.yaw += (yawT - g.yaw) * (1 - Math.exp(-dt * 4)); sprite.rotation.y = g.yaw;
      const br = Math.sin(clock * 1.55), talk = sayOn ? 1 : 0;
      g.talk = (g.talk || 0) + (talk - (g.talk || 0)) * Math.min(1, dt * 5);
      const wave = (seq.phase === 'welcome') ? Math.sin(clock * 5) * 0.006 : 0;           // a little bob when she greets you
      sprite.scale.set(PH * s.aspect * flipW, PH * (1 + 0.0035 * br + 0.0025 * g.talk * Math.sin(clock * 9) + wave), 1);
      const dzw = -(M.z - g.lastZ); g.lastZ = M.z; const along = Math.abs(dzw) < 0.3 ? dzw : 0;
      board.wheels.forEach((w) => { w.rotation.x += along / (board.wheelR * U); });
      board.glow.material.opacity = 0.26 + 0.1 * Math.sin(clock * 2.4) + Math.min(0.2, g.sp * 1.1);
      g.pitch += (clamp(g.sp * 0.3, 0, 0.075) - g.pitch) * Math.min(1, dt * 2.6);
      lean.rotation.x = g.pitch; lean.rotation.z = Math.sin(clock * 0.9) * 0.006 * (1 + g.sp * 6) + Math.sin(clock * 0.52) * 0.004;
      holder.position.y = DECK;
    };
    return g;
  }

  /* ---------- state ---------- */`);

rep(`  else loadGlbMayla().then((g) => { gm = g; glbState = 'ready'; wake(); })`,
    `  else (/[?&]model=3d/.test(location.search) ? loadGlbMayla() : loadPhotoLayla().catch((e) => { console.warn('photo Layla unavailable, trying the 3D model', e); return loadGlbMayla(); })).then((g) => { gm = g; glbState = 'ready'; wake(); })`);

fs.writeFileSync('assets/js/lobby3d.js', s);
console.log('patched');
