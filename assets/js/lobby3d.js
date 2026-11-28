/* Three.js showroom: the supplied render is lifted into 3D with a depth model of the hall
   (one-point perspective: floor, ceiling, side walls, end wall), so the camera really travels down it.

   MOVEMENT IS CONTINUOUS (no stops): drag / scroll / hold arrow keys / W-S / the scrubber / Auto-walk all move
   the same camera along the hall with smooth easing and inertia, from the entrance to the end wall.
   LOOKING AROUND: drag sideways, arrow left/right, mouse parallax, and on phones the gyroscope
   (DeviceOrientation -> heading, calibrated when enabled; iOS asks permission via the "Tilt to look" button).
   If WebGL or the module fails, lobby.js (CSS version) takes over.
   NOTE: the render still has MOCK baked-in text/screens: replace assets/img/lobby-*.jpg + FRAMES before launch. */
import * as THREE from '../vendor/three.module.min.js';

const S = window.SITE, base = window.SITE_BASE || '';
const $ = (id) => document.getElementById(id);
const lobby = $('lobby');
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function fallback(err) {
  console.warn('3D lobby unavailable, using CSS version', err);
  const c = $('gl'); if (c) c.remove(); lobby.classList.remove('gl-on');
  const s = document.createElement('script'); s.src = base + 'assets/js/lobby.js'; document.body.appendChild(s);
}

try { await start(); } catch (e) { fallback(e); }

async function start() {
  /* ---------- the model of the hall (pixels of the 1920x1280 render) ---------- */
  const W = 1920, H = 1280, F = 1663;              // F: focal length in px for a ~60 degree view
  const VP = { x: 955, y: 610 };                   // vanishing point
  const EW = { hw: 137, up: 180, down: 135 };      // half sizes of the end wall as seen in the render
  const ZEND = 6;                                  // hall length in "hall widths" (hall half-width = 0.5)
  const ZMAX = 3.35;                               // how far the camera may walk (kept short: the source frames are small)
  const FRAMES = [                                 // [left, top, w, h] in % of the render; pair = 0 big, 1 middle, 2 far
    { r: [2.9, 29.7, 20.6, 55.5], slug: 'menswear-store-trichy', pair: 0 },
    { r: [25.4, 37.1, 9.3, 31.6], slug: 'food-court', pair: 1 },
    { r: [35.1, 41.2, 6.9, 20.3], slug: 'ice-cream-hub', pair: 2 },
    { r: [57.6, 41.0, 7.0, 21.1], slug: 'olive-bedroom', pair: 2 },
    { r: [65.0, 36.9, 9.7, 32.3], slug: 'walk-in-wardrobe', pair: 1 },
    { r: [76.3, 29.3, 20.8, 55.9], slug: 'villa-living-tv-unit', pair: 0 },
  ].map((f) => ({ ...f, px: [f.r[0] * W / 100, f.r[1] * H / 100, (f.r[0] + f.r[2]) * W / 100, (f.r[1] + f.r[3]) * H / 100] }));
  const bySlug = {}; S.projects.forEach((p) => { bySlug[p.slug] = p; });
  const GUIDE = { x0: 910, x1: 1000, y0: 600, y1: 800, z: ZEND * EW.down / 170 };   // the guide in the far plate is a flat standee

  function depth(px, py) {
    if (px > GUIDE.x0 && px < GUIDE.x1 && py > GUIDE.y0 && py < GUIDE.y1) return GUIDE.z;
    const dx = Math.abs(px - VP.x), dy = py - VP.y; let z = ZEND;
    if (dx > EW.hw) z = Math.min(z, ZEND * EW.hw / dx);
    const hy = dy > 0 ? EW.down : EW.up;
    if (Math.abs(dy) > hy) z = Math.min(z, ZEND * hy / Math.abs(dy));
    for (const f of FRAMES) if (px >= f.px[0] && px <= f.px[2] && py >= f.px[1] && py <= f.px[3]) { z *= 0.93; break; }
    return z;
  }
  const to3 = (px, py, out) => { const z = depth(px, py); return out.set((px - VP.x) / F * z, -(py - VP.y) / F * z, -z); };

  /* ---------- renderer, textures, mesh ---------- */
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; lobby.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x120507);
  const loader = new THREE.TextureLoader();
  const load = (u) => new Promise((res, rej) => loader.load(u, res, undefined, rej));
  const [far, near] = await Promise.all([load(base + 'assets/img/lobby-far.jpg?v=2'), load(base + 'assets/img/lobby-near.jpg?v=2')]);
  [far, near].forEach((t) => { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); });

  const NX = 192, NY = 128, pos3 = new Float32Array((NX + 1) * (NY + 1) * 3), uvs = new Float32Array((NX + 1) * (NY + 1) * 2), idx = [];
  const tmp = new THREE.Vector3();
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const k = j * (NX + 1) + i, px = i / NX * W, py = j / NY * H;
    to3(px, py, tmp); pos3.set([tmp.x, tmp.y, tmp.z], k * 3); uvs.set([i / NX, 1 - j / NY], k * 2);
    if (i < NX && j < NY) { const a = k, b = k + 1, c = k + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos3, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uFar: { value: far }, uNear: { value: near }, uMix: { value: 0 }, uPatch: { value: 0 }, uGlow: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform sampler2D uFar, uNear; uniform float uMix, uPatch, uGlow; varying vec2 vUv;
      // sheer black stockings: recolour warm skin tones inside a leg rectangle, keep the light/shadow so legs stay 3D
      float box(vec2 uv, vec4 r){ vec2 d = max(r.xy - uv, uv - r.zw); return 1.0 - smoothstep(0.0, 0.0035, max(d.x, d.y)); }
      vec3 stock(vec3 c, float m){
        float l = dot(c, vec3(0.299, 0.587, 0.114));
        float skin = smoothstep(0.02, 0.09, c.r - c.b) * smoothstep(0.14, 0.24, l);
        vec3 s = vec3(0.022, 0.019, 0.021) + vec3(0.30, 0.285, 0.29) * pow(l, 1.15);
        return mix(c, s, m * skin);
      }
      void main(){
        // paint over the baked counter/explore (bottom corners) and header (top) with neighbouring floor/ceiling
        float bot = step(vUv.y, 0.068) * (step(vUv.x, 0.115) + step(0.835, vUv.x));
        float top = step(0.925, vUv.y);
        vec2 uq = vUv + vec2(0.0, 0.06 * bot - 0.085 * top);
        vec4 a = texture2D(uFar, uq);
        a.rgb = stock(a.rgb, box(vUv, vec4(0.4917, 0.4000, 0.5042, 0.4320)));
        // lift the guide out of the far plate (copy wall panelling from just above her) so she can "leave" as we walk on
        vec2 gc = vec2(0.4995, 0.4); vec2 gd = abs(vUv - gc) - vec2(0.034, 0.112);
        float m = 1.0 - smoothstep(0.0, 0.016, max(gd.x, gd.y));
        vec4 p = texture2D(uFar, vUv + vec2(0.0, 0.15));
        a = mix(a, p, m * uPatch);
        vec4 b = texture2D(uNear, uq);
        b.rgb = stock(b.rgb, box(vUv, vec4(0.4802, 0.1400, 0.5188, 0.2281)));
        // the baked-in tagline differs between the two plates: never crossfade it
        float ui = step(vUv.x, 0.31) * step(0.68, vUv.y);
        vec3 c = mix(a.rgb, b.rgb, uMix * (1.0 - clamp(ui, 0.0, 1.0)));
        c += vec3(0.20, 0.03, 0.04) * uGlow * smoothstep(0.55, 0.0, distance(vUv, vec2(0.497, 0.52)));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(geo, mat));
  const camera = new THREE.PerspectiveCamera(42, 1.5, 0.05, 30);
  lobby.classList.add('gl-on');

  /* ---------- the guide's hat: black sinamay wide-brim hat with satin crown, bow loops and feathers ---------- */
  function drawHat() {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 560; const g = c.getContext('2d');
    let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    g.translate(500, 330); g.rotate(-12 * Math.PI / 180);               // origin = centre of the brim, tilted like the reference
    // soft shadow the brim throws on the forehead
    g.save(); g.translate(0, 40); g.scale(1, 0.2);
    let sh = g.createRadialGradient(0, 0, 0, 0, 0, 430); sh.addColorStop(0, 'rgba(0,0,0,.55)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sh; g.beginPath(); g.arc(0, 0, 430, 0, 7); g.fill(); g.restore();
    // brim: underside edge, then the woven top
    g.fillStyle = '#030304'; g.beginPath(); g.ellipse(0, 10, 470, 105, 0, 0, 7); g.fill();
    const lg = g.createLinearGradient(-470, -110, 470, 110); [[0, '#09090b'], [.45, '#141317'], [.78, '#2b2931'], [1, '#0d0c0f']].forEach(([o, col]) => lg.addColorStop(o, col));
    g.fillStyle = lg; g.beginPath(); g.ellipse(0, 0, 470, 105, 0, 0, 7); g.fill();
    g.save(); g.beginPath(); g.ellipse(0, 0, 468, 103, 0, 0, 7); g.clip();
    for (let i = 4; i <= 72; i++) { const k = i / 72; g.strokeStyle = `rgba(170,160,185,${(0.03 + rnd() * 0.11).toFixed(3)})`; g.lineWidth = 0.7 + rnd() * 1.6; g.beginPath(); g.ellipse(0, 0, 470 * k, 105 * k, 0, 0, 7); g.stroke(); }
    for (let i = 4; i <= 53; i++) { const k = i / 53; g.strokeStyle = `rgba(120,110,135,${(0.03 + rnd() * 0.08).toFixed(3)})`; g.lineWidth = 0.8 + rnd() * 1.2; g.beginPath(); g.ellipse(7, 3, 470 * k, 105 * k, 0, 0, 7); g.stroke(); }   // second weave, slightly offset: moire
    for (let i = 0; i < 260; i++) { const a = rnd() * 6.283; g.strokeStyle = `rgba(150,140,165,${(0.03 + rnd() * 0.06).toFixed(3)})`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * 480, Math.sin(a) * 110); g.stroke(); }
    g.restore();
    g.strokeStyle = '#040405'; g.lineWidth = 8; g.beginPath(); g.ellipse(0, 0, 468, 103, 0, 0, 7); g.stroke();
    g.strokeStyle = 'rgba(205,195,218,.4)'; g.lineWidth = 2.4; g.beginPath(); g.ellipse(0, 0, 465, 100, 0, -1.5, -0.1); g.stroke();   // glint along the upper rim
    // satin crown piece
    g.save(); g.translate(80, -66); g.rotate(-0.22);
    const cg = g.createLinearGradient(-150, -60, 150, 60); [[0, '#050506'], [.3, '#2c2b33'], [.62, '#0b0b0d'], [1, '#19181d']].forEach(([o, col]) => cg.addColorStop(o, col));
    g.fillStyle = cg; g.beginPath(); g.ellipse(0, 0, 150, 66, 0, 0, 7); g.fill();
    g.strokeStyle = 'rgba(210,200,222,.28)'; g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 146, 62, 0, 3.5, 5.2); g.stroke(); g.restore();
    // feather spikes + barbs
    g.strokeStyle = '#060607'; g.lineCap = 'round';
    [[-250, -95, -330, -250, -300, -150, 6], [-215, -110, -255, -265, -250, -170, 5], [-170, -118, -190, -235, -185, -165, 4]].forEach(([x0, y0, x1, y1, cx, cy, w]) => {
      g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(cx, cy, x1, y1); g.stroke();
      g.lineWidth = 1.4; g.strokeStyle = 'rgba(120,110,130,.5)'; for (let t = 0.1; t < 1; t += 0.07) { const x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * cx + t * t * x1, y = (1 - t) * (1 - t) * y0 + 2 * (1 - t) * t * cy + t * t * y1; g.beginPath(); g.moveTo(x, y); g.lineTo(x - 22 * (1 - t), y + 6); g.moveTo(x, y); g.lineTo(x + 14 * (1 - t), y - 8); g.stroke(); }
      g.strokeStyle = '#060607';
    });
    // bow loops of woven sinamay
    [[-32, 1.0], [8, 1.15], [46, 0.9], [-66, 0.8]].forEach(([deg, k]) => {
      g.save(); g.translate(-185, -72); g.rotate(deg * Math.PI / 180); g.scale(k, k);
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(60, -90, 200, -64, 165, 12); g.bezierCurveTo(142, 64, 40, 44, 0, 0);
      g.fillStyle = 'rgba(7,7,9,.94)'; g.fill(); g.strokeStyle = 'rgba(165,155,180,.55)'; g.lineWidth = 3; g.stroke();
      g.strokeStyle = 'rgba(150,140,165,.25)'; g.lineWidth = 1.3; for (let j = 1; j < 6; j++) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(60, -90 + j * 14, 200, -64 + j * 12, 165, 12); g.stroke(); }
      g.restore();
    });
    // bow knot
    g.save(); g.translate(-185, -72); g.rotate(-0.15); const kg = g.createLinearGradient(-30, -24, 30, 24); [[0, '#050506'], [.5, '#34323a'], [1, '#0b0b0d']].forEach(([o, col]) => kg.addColorStop(o, col));
    g.fillStyle = kg; g.beginPath(); g.roundRect ? g.roundRect(-30, -24, 60, 48, 12) : g.rect(-30, -24, 60, 48); g.fill(); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  }
  const hat = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.56), new THREE.MeshBasicMaterial({ map: drawHat(), transparent: true, depthWrite: false }));
  scene.add(hat);
  const HAT = { far: { x: 956, y: 617.5, w: 48 }, near: { x: 965, y: 637, w: 178 } };   // brim centre + width in render pixels, for each plate
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- state ---------- */
  const SAY = [
    'Welcome! I am your guide. Walk with me down the hall, and tap any frame to step inside a project.',
    'Here is our second pair. Tap a frame to look inside.',
    'The last pair before the end of the hall. Tap one to explore.',
    'That is the showroom! Book a consultation and let us design your space.',
  ];
  const NAMES = ['Entrance', 'Second pair', 'Third pair', 'The end of the hall'];
  const idxOf = (z) => (z < 0.5 ? 0 : z < 1.6 ? 1 : z < 2.75 ? 2 : 3);

  let pos = -0.45, target = 0, fling = 0, auto = false, keyDir = 0;     // continuous walk along the hall
  let dragYaw = 0, gyroYaw = 0, gyroYawT = 0, gyroPitch = 0, gyroPitchT = 0, gyroOn = false;
  let parX = 0, parY = 0, tgtX = 0, tgtY = 0, introMix = 0, speed = 0;
  let W_ = 0, H_ = 0, moved = 0, cur = -1, running = false, last = 0, scrubbing = false, tweens = [];

  const tween = (get, set, to, dur, delay = 0) => {
    tweens = tweens.filter((t) => t.set !== set);
    if (reduce) { set(to); wake(); return; }
    tweens.push({ from: get(), to, dur, set, t0: performance.now() + delay }); wake();
  };
  function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }

  function resize() {
    W_ = lobby.clientWidth; H_ = lobby.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, W_ < 700 ? 1.75 : 2)); renderer.setSize(W_, H_, false);
    camera.aspect = W_ / H_; lobby.classList.toggle('portrait', camera.aspect < 1.05);   // the baked tagline is off-screen only in portrait
    camera.userData.baseFov = camera.aspect >= 1.5 ? 2 * Math.atan(0.5772 / camera.aspect) * 180 / Math.PI : 42.1;
    camera.updateProjectionMatrix(); wake();
  }
  window.addEventListener('resize', resize);
  const maxYaw = () => {
    const hv = 2 * Math.atan(Math.tan(camera.userData.baseFov * Math.PI / 360) * camera.aspect) * 180 / Math.PI;
    return Math.max(0, (60 - hv) / 2) * 0.8 * Math.PI / 180;
  };

  /* ---------- hotspots: DOM anchors that follow the projected frames ---------- */
  const hotsEl = $('hots3d');
  const anchors = FRAMES.map((f) => {
    const p = bySlug[f.slug], a = document.createElement('a');
    a.className = 'hot'; a.href = base + 'projects/' + p.slug + '.html'; a.dataset.slug = p.slug;
    a.dataset.label = p.name + ' · ' + p.typeLabel; a.setAttribute('aria-label', p.name + ', ' + p.typeLabel);
    hotsEl.appendChild(a); return { el: a, px: f.px, pair: f.pair };
  });
  const expl = document.createElement('a');   // the baked-in "Explore the gallery" link
  expl.className = 'hot explore3d'; expl.href = base + 'portfolio.html'; expl.setAttribute('aria-label', 'Explore the gallery');
  hotsEl.appendChild(expl); anchors.push({ el: expl, px: [1630, 1205, 1860, 1255], pair: -1, plain: true });

  const v = new THREE.Vector3();
  function projectBox(px) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ok = true;
    [[px[0], px[1]], [px[2], px[1]], [px[2], px[3]], [px[0], px[3]]].forEach(([x, y]) => {
      to3(x, y, v); v.applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -0.12) { ok = false; return; }
      v.applyMatrix4(camera.projectionMatrix);
      const sx = (v.x + 1) / 2 * W_, sy = (1 - v.y) / 2 * H_;
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    });
    return ok ? [x0, y0, x1, y1] : null;
  }
  function placeAnchors() {
    const pair = cur > -1 && cur < 3 ? cur : -2;
    anchors.forEach((a) => {
      const b = projectBox(a.px), el = a.el;
      const vis = b && b[2] > 0 && b[0] < W_ && b[3] > 0 && b[1] < H_ && (b[2] - b[0]) < W_ * 2.2;
      el.style.display = vis ? 'block' : 'none'; if (!vis) return;
      el.style.left = b[0] + 'px'; el.style.top = b[1] + 'px'; el.style.width = (b[2] - b[0]) + 'px'; el.style.height = (b[3] - b[1]) + 'px';
      el.classList.toggle('on', !a.plain && a.pair === pair);
    });
  }

  /* ---------- HUD ---------- */
  const label = $('stoplabel'), hint = $('hint'), endcta = $('endcta'), intro = $('intro'), say = $('lobby-say'), vbtn = $('lobby-voice');
  const range = $('walkrange'), play = $('walkplay'), gbtn = $('gyrobtn');
  let used = false; try { used = sessionStorage.getItem('rw-walked') === '1'; } catch (e) {}
  function hud(i) {
    cur = i; label.textContent = NAMES[i];
    endcta.classList.toggle('off', i !== 3); endcta.setAttribute('aria-hidden', i !== 3);
    lobby.classList.toggle('at-end', i === 3);
    intro.classList.toggle('off', i !== 0);
    say.textContent = SAY[i]; if (window.WalkPlayer && window.WalkPlayer.speak) window.WalkPlayer.speak(SAY[i]);
    try { history.replaceState(null, '', i ? '#stop=' + (i + 1) : location.pathname + location.search); } catch (e) {}
  }
  function markUsed() {
    if (used) return; used = true; hint.classList.add('gone');
    try { sessionStorage.setItem('rw-walked', '1'); } catch (e) {}
  }
  if (used) hint.classList.add('gone');
  function setAuto(on) {
    auto = on && !reduce; play.setAttribute('aria-pressed', auto);
    play.textContent = auto ? '❚❚ Pause' : (target >= ZMAX - 0.01 ? '↺ Walk again' : '▶ Auto-walk');
    if (auto) { fling = 0; markUsed(); wake(); }
  }
  const walkTo = (z) => { target = clamp(z, 0, ZMAX); wake(); };

  /* ---------- the frame loop ---------- */
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), eu = new THREE.Euler(), zee = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();

  function frame(now) {
    if (document.body.classList.contains('player-open')) { running = false; return; }
    const dt = clamp((now - last) / 1000 || 0.016, 0.001, 0.05); last = now;
    let busy = false;

    tweens = tweens.filter((t) => {
      if (now < t.t0) { busy = true; return true; }
      const p = clamp((now - t.t0) / t.dur, 0, 1); t.set(t.from + (t.to - t.from) * ease(p)); if (p < 1) { busy = true; return true; } return false;
    });

    if (keyDir) { target += keyDir * 1.15 * dt; auto && setAuto(false); markUsed(); busy = true; }
    if (auto) { target += 0.48 * dt; busy = true; if (target >= ZMAX) { target = ZMAX; setAuto(false); } }
    if (Math.abs(fling) > 0.01) { target += fling * dt; fling *= Math.pow(0.05, dt); busy = true; } else fling = 0;
    target = clamp(target, 0, ZMAX);

    const prev = pos, k = reduce ? 1 : 1 - Math.exp(-dt * 5.5);
    pos += (target - pos) * k; if (Math.abs(target - pos) < 0.0004) pos = target; else busy = true;
    speed += (clamp((pos - prev) / dt, -2, 2) - speed) * Math.min(1, dt * 8);

    // look around + parallax (smoothed)
    const dx = tgtX - parX, dy = tgtY - parY; if (Math.abs(dx) > .001 || Math.abs(dy) > .001) { parX += dx * Math.min(1, dt * 6); parY += dy * Math.min(1, dt * 6); busy = true; }
    if (gyroOn && gotSensor) { gyroYaw += (gyroYawT - gyroYaw) * Math.min(1, dt * 9); gyroPitch += (gyroPitchT - gyroPitch) * Math.min(1, dt * 9); busy = true; }

    const i = idxOf(pos); if (i !== cur) hud(i);
    if (!scrubbing) { range.value = Math.round(pos / ZMAX * 1000); }
    range.style.setProperty('--fill', (pos / ZMAX * 100).toFixed(1) + '%');
    if (!auto && play.textContent.indexOf('Auto') < 0 && play.textContent.indexOf('Pause') < 0) { /* keep label */ }

    render();
    if (busy || keyDir || auto) requestAnimationFrame(frame); else running = false;
  }
  // the lobby sleeps while a walkthrough is open, and wakes when it closes
  new MutationObserver(() => { if (!document.body.classList.contains('player-open')) wake(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  function render() {
    const m = maxYaw(), yaw = clamp(dragYaw + gyroYaw, -m, m);
    const sway = reduce ? 0 : Math.sin(pos * 9) * 0.006 * clamp(Math.abs(speed) * 2, 0, 1);
    camera.fov = (camera.userData.baseFov || 42) + (reduce ? 0 : clamp(Math.abs(speed), 0, 1.2) * 1.8);
    camera.position.set(parX * (gyroOn ? 0.14 : 0.05), parY * 0.03 + sway, -pos);
    camera.rotation.set(-parY * 0.012 + clamp(-gyroPitch * 0.5, -0.12, 0.12), yaw - parX * (gyroOn ? 0.02 : 0.018), sway * 1.5, 'YXZ');
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    mat.uniforms.uMix.value = introMix * (1 - smooth(0.05, 0.45, pos));       // the guide is near you at the entrance, then leads ahead
    mat.uniforms.uPatch.value = smooth(2.1, 3.0, pos); mat.uniforms.uGlow.value = smooth(2.6, 3.35, pos) * 0.6;
    // the hat rides on her head: it follows the far->near walk-in and leaves with her at the end of the hall
    const hm = mat.uniforms.uMix.value, hz = GUIDE.z * 0.985, hw = lerp(HAT.far.w, HAT.near.w, hm), hx = lerp(HAT.far.x, HAT.near.x, hm), hy = lerp(HAT.far.y, HAT.near.y, hm) - 0.05 * hw;
    hat.position.set((hx - VP.x) / F * hz, -(hy - VP.y) / F * hz, -hz); hat.scale.set(hw / F * hz, hw / F * hz, 1);
    hat.material.opacity = 1 - mat.uniforms.uPatch.value; hat.visible = hat.material.opacity > 0.02;
    renderer.render(scene, camera); placeAnchors();
  }

  /* ---------- input: continuous walking ---------- */
  const locked = () => document.body.classList.contains('player-open');
  const REACH = 3.0;                       // dragging one screen height walks this far
  let dragging = false, axis = '', sx = 0, sy = 0, sTarget = 0, sYaw = 0, vy = 0, ly = 0, lt = 0;
  lobby.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,input,.topbar,.guide,.walkbar,.endcta .btn')) return;
    dragging = true; axis = ''; sx = e.clientX; sy = e.clientY; sTarget = target; sYaw = dragYaw; moved = 0; fling = 0; vy = 0; ly = e.clientY; lt = performance.now();
    auto && setAuto(false);
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !dragging) { tgtX = (e.clientX / W_ - .5) * 2; tgtY = (e.clientY / H_ - .5) * 2; wake(); }
    if (!dragging || locked()) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; moved = Math.max(moved, Math.abs(dx), Math.abs(dy));
    if (!axis && moved > 10) axis = Math.abs(dy) >= Math.abs(dx) * 0.8 ? 'y' : 'x';
    if (axis === 'y') {
      target = clamp(sTarget - dy / H_ * REACH, 0, ZMAX);
      const t = performance.now(); if (t - lt > 16) { vy = vy * .6 + ((e.clientY - ly) / (t - lt)) * .4; ly = e.clientY; lt = t; }
      markUsed(); wake();
    } else if (axis === 'x') { const m = maxYaw(); dragYaw = clamp(sYaw + dx / W_ * (m * 2.2), -m, m); wake(); }
  });
  const release = () => {
    if (!dragging) return; dragging = false;
    if (axis === 'y' && performance.now() - lt < 90) fling = clamp(-vy * 1000 / H_ * REACH * 0.9, -3, 3);   // inertia: keep gliding after a flick
    wake();
  };
  window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);

  lobby.addEventListener('wheel', (e) => {
    if (locked()) return;
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1); auto && setAuto(false); fling = 0;
    target = clamp(target + d * 0.0017, 0, ZMAX); markUsed(); wake();
  }, { passive: true });

  const KEYS = { ArrowUp: 1, w: 1, W: 1, ArrowDown: -1, s: -1, S: -1 };
  document.addEventListener('keydown', (e) => {
    if (locked() || e.metaKey || e.ctrlKey) return;
    const t = document.activeElement && document.activeElement.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
    if (KEYS[e.key]) { keyDir = KEYS[e.key]; wake(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'a' || e.key === 'd') { const m = maxYaw(); dragYaw = clamp(dragYaw + (e.key === 'ArrowLeft' || e.key === 'a' ? .05 : -.05), -m, m); wake(); e.preventDefault(); }
    else if (e.key === 'Home') { walkTo(0); e.preventDefault(); } else if (e.key === 'End') { walkTo(ZMAX); e.preventDefault(); }
    else if (e.key === ' ' && t !== 'BUTTON' && t !== 'A') { setAuto(!auto); e.preventDefault(); }
  });
  document.addEventListener('keyup', (e) => { if (KEYS[e.key]) { keyDir = 0; } });

  range.addEventListener('input', () => { scrubbing = true; auto && setAuto(false); fling = 0; walkTo(range.value / 1000 * ZMAX); markUsed(); });
  const endScrub = () => { scrubbing = false; };
  range.addEventListener('change', endScrub); range.addEventListener('pointerup', endScrub); range.addEventListener('blur', endScrub);
  play.addEventListener('click', () => { if (!auto && target >= ZMAX - 0.01) walkTo(0); setAuto(!auto); });

  /* ---------- gyroscope: turn your phone to look left and right ---------- */
  const hasSensor = 'DeviceOrientationEvent' in window;
  const coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  let g0 = null, gotSensor = false;
  function onOrient(e) {
    if (e.beta == null || e.gamma == null || locked()) return;
    const d = Math.PI / 180, ang = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * d;
    eu.set(e.beta * d, (e.alpha || 0) * d, -e.gamma * d, 'YXZ'); q.setFromEuler(eu); q.multiply(qb); q.multiply(qa.setFromAxisAngle(zee, -ang));
    dir.set(0, 0, -1).applyQuaternion(q);
    const yawD = Math.atan2(-dir.x, -dir.z), pitchD = Math.asin(clamp(dir.y, -1, 1));
    if (!g0) g0 = { y: yawD, p: pitchD };
    let dy = yawD - g0.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    gyroYawT = clamp(dy * 1.7, -0.9, 0.9); gyroPitchT = clamp(pitchD - g0.p, -0.6, 0.6);
    tgtX = clamp(gyroYawT / 0.3, -1, 1); tgtY = clamp(-gyroPitchT / 0.3, -1, 1);
    gotSensor = true; wake();
  }
  function setGyro(on) {
    gyroOn = on; gotSensor = false; gbtn.setAttribute('aria-pressed', on); gbtn.textContent = on ? 'Tilt: on' : 'Tilt to look';
    if (on) { g0 = null; window.addEventListener('deviceorientation', onOrient); wake(); }
    else { window.removeEventListener('deviceorientation', onOrient); gyroYawT = gyroPitchT = 0; tgtX = tgtY = 0; wake(); }
  }
  const forceGyro = /[?&]gyro=1/.test(location.search);        // ?gyro=1 turns the tilt feature on for testing on any device
  if (hasSensor && (coarse || 'ontouchstart' in window || forceGyro)) {
    gbtn.hidden = false;
    const needsAsk = typeof DeviceOrientationEvent.requestPermission === 'function';      // iOS 13+
    gbtn.addEventListener('click', async () => {
      if (gyroOn) { setGyro(false); return; }
      if (!window.isSecureContext) { window.toast && window.toast('Motion look-around needs a secure (https) page.'); return; }
      if (needsAsk) {
        try { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') { window.toast && window.toast('Motion access was not allowed.'); return; } }
        catch (err) { window.toast && window.toast('Could not start motion sensors.'); return; }
      }
      setGyro(true);
    });
    if (!needsAsk && window.isSecureContext && (coarse || forceGyro)) setGyro(true);   // Android: no prompt needed, start right away
  }

  if (vbtn && window.WalkPlayer) vbtn.addEventListener('click', () => { const on = !window.WalkPlayer.isVoice(); window.WalkPlayer.setVoice(on); vbtn.setAttribute('aria-pressed', on); if (on) window.WalkPlayer.speak(SAY[Math.max(0, cur)]); });
  else if (vbtn) vbtn.remove();

  /* ---------- opening a project keeps your place in the hall ---------- */
  function openProject(slug, el) {
    let o = {}; if (el) { const b = el.getBoundingClientRect(); o = { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; }
    window.WalkPlayer.open(slug, { origin: o, onNext: (n) => openProject(n.slug) });
  }
  lobby.addEventListener('click', (e) => {
    const a = e.target.closest('.hot:not(.explore3d)'); if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); if (moved > 10) { moved = 0; return; }
    openProject(a.dataset.slug, a);
  });

  /* ---------- start: the guide walks in ---------- */
  function playWalk() {
    introMix = 0; tween(() => introMix, (m) => { introMix = m; }, 1, 5200, 900);
    const el = intro; el.style.opacity = ''; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    wake();
  }
  // once the tagline has faded in, hand its opacity to CSS so it can fade out again as we walk away
  intro.addEventListener('animationend', () => { intro.style.animation = 'none'; intro.style.opacity = '1'; });
  $('replay').addEventListener('click', () => { auto && setAuto(false); fling = 0; walkTo(0); playWalk(); });

  resize();
  const m0 = /stop=(\d)/.exec(location.hash);
  const start0 = m0 ? [0, 0, 1.0, 2.2, ZMAX][clamp(+m0[1], 1, 4)] : 0;    // #stop=1..4 comes from "Back to the lobby" in a walkthrough
  pos = start0 ? start0 : -0.45; target = start0; cur = -1; hud(idxOf(start0)); render();
  const ld = $('loader'); ld.classList.add('done'); setTimeout(() => ld.remove(), 1300);
  if (!start0) playWalk(); else introMix = 0;
  wake();
  window.RWLobby = { walkTo, getPos: () => pos, setGyro, getLook: () => ({ yaw: dragYaw + gyroYaw, parX }) };   // handy for debugging
}
