/* Three.js showroom: the supplied render is lifted into 3D with a depth model of the hall
   (one-point perspective: floor, ceiling, side walls, end wall), so the camera can really travel down it.
   Stops: 0 entrance (guide walks in) -> 1 second pair -> 2 third pair -> 3 end wall + booking.
   The first pair of frames is tappable at the entrance. If WebGL or the module fails, lobby.js (CSS version) takes over.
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
  /* ---------- the model of the hall (all numbers are pixels of the 1920x1280 render) ---------- */
  const W = 1920, H = 1280, F = 1663;              // F: focal length in px for a ~60 degree view
  const VP = { x: 955, y: 610 };                   // vanishing point
  const EW = { hw: 137, up: 180, down: 135 };      // half sizes of the end wall as seen in the render
  const ZEND = 6;                                  // hall length in "hall widths" (hall half-width = 0.5)
  const FRAMES = [                                 // [left, top, w, h] in % of the render
    { r: [2.9, 29.7, 20.6, 55.5], slug: 'menswear-store-trichy', pair: 0 },
    { r: [25.4, 37.1, 9.3, 31.6], slug: 'food-court', pair: 1 },
    { r: [35.1, 41.2, 6.9, 20.3], slug: 'ice-cream-hub', pair: 2 },
    { r: [57.6, 41.0, 7.0, 21.1], slug: 'olive-bedroom', pair: 2 },
    { r: [65.0, 36.9, 9.7, 32.3], slug: 'walk-in-wardrobe', pair: 1 },
    { r: [76.3, 29.3, 20.8, 55.9], slug: 'villa-living-tv-unit', pair: 0 },
  ].map((f) => ({ ...f, px: [f.r[0] * W / 100, f.r[1] * H / 100, (f.r[0] + f.r[2]) * W / 100, (f.r[1] + f.r[3]) * H / 100] }));
  const bySlug = {}; S.projects.forEach((p) => { bySlug[p.slug] = p; });
  const GUIDE = { x0: 910, x1: 1000, y0: 600, y1: 800, z: ZEND * EW.down / 170 };   // the guide in the "far" plate is a flat standee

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
  const [far, near] = await Promise.all([load(base + 'assets/img/lobby-far.jpg'), load(base + 'assets/img/lobby-near.jpg')]);
  [far, near].forEach((t) => { t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); });

  const NX = 192, NY = 128, pos = new Float32Array((NX + 1) * (NY + 1) * 3), uvs = new Float32Array((NX + 1) * (NY + 1) * 2), idx = [];
  const tmp = new THREE.Vector3();
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const k = j * (NX + 1) + i, px = i / NX * W, py = j / NY * H;
    to3(px, py, tmp); pos.set([tmp.x, tmp.y, tmp.z], k * 3); uvs.set([i / NX, 1 - j / NY], k * 2);
    if (i < NX && j < NY) { const a = k, b = k + 1, c = k + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uFar: { value: far }, uNear: { value: near }, uMix: { value: 0 }, uPatch: { value: 0 }, uGlow: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform sampler2D uFar, uNear; uniform float uMix, uPatch, uGlow; varying vec2 vUv;
      void main(){
        // paint over the baked counter/explore (bottom corners) and header (top) with neighbouring floor/ceiling
        float bot = step(vUv.y, 0.068) * (step(vUv.x, 0.115) + step(0.835, vUv.x));
        float top = step(0.925, vUv.y);
        vec2 uq = vUv + vec2(0.0, 0.06 * bot - 0.085 * top);
        vec4 a = texture2D(uFar, uq);
        // lift the guide out of the far plate (copy wall pixels from just beside her) so she can "leave" as we walk on
        vec2 gc = vec2(0.4995, 0.4); vec2 gd = abs(vUv - gc) - vec2(0.034, 0.112);
        float m = 1.0 - smoothstep(0.0, 0.016, max(gd.x, gd.y));
        vec4 p = texture2D(uFar, vUv + vec2(0.0, 0.15));
        a = mix(a, p, m * uPatch);
        vec4 b = texture2D(uNear, uq);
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

  /* ---------- state + animation ---------- */
  const STOPS = [0, 1.0, 2.2, 3.35];   // kept short: the source frames are small, so deeper travel would just blur them
  const NAMES = ['Entrance', 'Stop 1 of 3', 'Stop 2 of 3', 'The end of the hall'];
  const SAY = [
    'Welcome! I am your guide. Tap any frame to step inside a project, or walk on with me.',
    'Here is our second pair. Tap a frame to look inside.',
    'The last pair before the end of the hall. Tap one to explore.',
    'That is the showroom! Book a consultation and let us design your space.',
  ];
  let stop = 0, cz = 0, yaw = 0, mix = 0, kick = 0, bob = 0, parX = 0, parY = 0, tgtX = 0, tgtY = 0, W_ = 0, H_ = 0;
  let tweens = [], dirty = true, running = false, moved = 0;

  function tween(get, set, to, dur, e = ease, delay = 0) {
    tweens = tweens.filter((t) => t.set !== set);
    if (reduce) { set(to); dirty = true; kick_(); return; }
    tweens.push({ from: get(), to, dur, e, set, t0: performance.now() + delay }); kick_();
  }
  function kick_() { if (!running) { running = true; requestAnimationFrame(frame); } }

  function resize() {
    W_ = lobby.clientWidth; H_ = lobby.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, W_ < 700 ? 1.75 : 2)); renderer.setSize(W_, H_, false);
    const aspect = W_ / H_; camera.aspect = aspect;
    camera.userData.baseFov = aspect >= 1.5 ? 2 * Math.atan(0.5772 / aspect) * 180 / Math.PI : 42.1;
    camera.updateProjectionMatrix(); dirty = true; kick_();
  }
  window.addEventListener('resize', resize);

  function maxYaw() {
    const hv = 2 * Math.atan(Math.tan(camera.userData.baseFov * Math.PI / 360) * camera.aspect) * 180 / Math.PI;
    return Math.max(0, (60 - hv) / 2) * 0.8 * Math.PI / 180;
  }

  /* hotspots: DOM anchors that follow the projected frames */
  const hotsEl = $('hots3d');
  const anchors = FRAMES.map((f, i) => {
    const p = bySlug[f.slug], a = document.createElement('a');
    a.className = 'hot'; a.href = base + 'projects/' + p.slug + '.html'; a.dataset.slug = p.slug;
    a.dataset.label = p.name + ' · ' + p.typeLabel; a.setAttribute('aria-label', p.name + ', ' + p.typeLabel);
    hotsEl.appendChild(a); return { el: a, px: f.px, pair: f.pair };
  });
  const expl = document.createElement('a');   // the baked-in "Explore the gallery" link
  expl.className = 'hot explore3d'; expl.href = base + 'portfolio.html'; expl.setAttribute('aria-label', 'Explore the gallery');
  hotsEl.appendChild(expl); anchors.push({ el: expl, px: [1630, 1205, 1860, 1255], pair: 0, plain: true });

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
    anchors.forEach((a) => {
      const b = projectBox(a.px), el = a.el;
      const vis = b && b[2] > 0 && b[0] < W_ && b[3] > 0 && b[1] < H_ && (b[2] - b[0]) < W_ * 2.2;
      el.style.display = vis ? 'block' : 'none'; if (!vis) return;
      el.style.left = b[0] + 'px'; el.style.top = b[1] + 'px'; el.style.width = (b[2] - b[0]) + 'px'; el.style.height = (b[3] - b[1]) + 'px';
      el.classList.toggle('on', !a.plain && a.pair === stop && stop < 3);
    });
  }

  function render() {
    camera.fov = (camera.userData.baseFov || 42) + kick * 3.2;
    camera.position.set(parX * 0.05, parY * 0.03 + bob * 0.02, -cz);
    camera.rotation.set(-parY * 0.012, yaw - parX * 0.018, 0, 'YXZ');
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    mat.uniforms.uMix.value = mix; mat.uniforms.uPatch.value = smooth(2.1, 3.0, cz); mat.uniforms.uGlow.value = smooth(2.6, 3.35, cz) * 0.6;
    renderer.render(scene, camera); placeAnchors();
  }

  function frame(now) {
    let busy = false;
    tweens = tweens.filter((t) => {
      const p = clamp((now - t.t0) / t.dur, 0, 1); if (now < t.t0) { busy = true; return true; }
      t.set(t.from + (t.to - t.from) * t.e(p)); if (p < 1) { busy = true; return true; } return false;
    });
    const dx = tgtX - parX, dy = tgtY - parY; if (Math.abs(dx) > .001 || Math.abs(dy) > .001) { parX += dx * .07; parY += dy * .07; busy = true; }
    render(); dirty = false;
    if (busy) requestAnimationFrame(frame); else running = false;
  }

  const setCz = (z) => { cz = z; const d = Math.abs(z - STOPS[stop]); bob = Math.sin(Math.min(1, d / 1.2) * Math.PI) * (reduce ? 0 : 1); kick = Math.min(1, Math.abs(z - lastZ) * 40); lastZ = z; };
  let lastZ = 0;
  const setYaw = (y) => { yaw = y; }, setMix = (m) => { mix = m; };
  const settleKick = () => { kick = 0; };

  /* ---------- HUD ---------- */
  const dots = $('dots'), label = $('stoplabel'), hint = $('hint'), endcta = $('endcta'), intro = $('intro'), say = $('lobby-say'), vbtn = $('lobby-voice');
  NAMES.forEach((n, i) => { const b = document.createElement('button'); b.className = 'dot'; b.type = 'button'; b.setAttribute('aria-label', n); b.addEventListener('click', () => go(i)); dots.appendChild(b); });
  let used = false; try { used = sessionStorage.getItem('rw-walked') === '1'; } catch (e) {}
  function hud() {
    [].forEach.call(dots.children, (d, i) => d.setAttribute('aria-current', i === stop));
    label.textContent = NAMES[stop];
    endcta.classList.toggle('off', stop !== 3); endcta.setAttribute('aria-hidden', stop !== 3);
    lobby.classList.toggle('at-end', stop === 3);
    intro.classList.toggle('off', stop !== 0);
    hint.classList.toggle('gone', used || stop !== 0);
    say.textContent = SAY[stop]; if (window.WalkPlayer && window.WalkPlayer.speak) window.WalkPlayer.speak(SAY[stop]);
    document.querySelectorAll('.stoplist a').forEach((a) => { a.classList.remove('cur'); });
  }
  function go(i) {
    i = clamp(i, 0, 3); if (i === stop) return;
    const prev = stop; stop = i;
    if (i > 0) { used = true; try { sessionStorage.setItem('rw-walked', '1'); } catch (e) {} }
    const dist = Math.abs(STOPS[i] - STOPS[prev]);
    tween(() => cz, setCz, STOPS[i], 1500 + dist * 280);
    if (prev === 0 && i > 0) tween(() => mix, setMix, 0, 1400);          // the guide turns and leads the way
    if (i === 0) tween(() => mix, setMix, 1, 3200, ease, 900);            // ...and welcomes you back
    tween(() => yaw, setYaw, 0, 900);
    setTimeout(settleKick, 2200);
    hud(); dirty = true; kick_();
    history.replaceState(null, '', i ? '#stop=' + i : location.pathname + location.search);
  }

  /* ---------- input ---------- */
  const locked = () => document.body.classList.contains('player-open');
  let sx = 0, sy = 0, syaw = 0, dragging = false;
  lobby.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,.topbar') ) return;
    dragging = true; sx = e.clientX; sy = e.clientY; syaw = yaw; moved = 0;
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !dragging) { tgtX = (e.clientX / W_ - .5) * 2; tgtY = (e.clientY / H_ - .5) * 2; kick_(); }
    if (!dragging || locked()) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; moved = Math.max(moved, Math.abs(dx), Math.abs(dy));
    if (Math.abs(dx) > Math.abs(dy)) { const m = maxYaw(); yaw = clamp(syaw + dx / W_ * (m * 2.2), -m, m); dirty = true; kick_(); }
  });
  const up = (e) => {
    if (!dragging) return; dragging = false;
    const dy = e.clientY - sy, dx = e.clientX - sx;
    if (!locked() && Math.abs(dy) > 50 && Math.abs(dy) > Math.abs(dx) * 1.2 && e.pointerType !== 'mouse') go(stop + (dy < 0 ? 1 : -1));
    else if (maxYaw() > 0 && moved > 8 && e.pointerType !== 'mouse') { /* keep the yaw the viewer chose */ }
  };
  window.addEventListener('pointerup', up); window.addEventListener('pointercancel', () => { dragging = false; });
  let wl = 0;
  lobby.addEventListener('wheel', (e) => { if (locked() || Date.now() < wl || Math.abs(e.deltaY) < 20) return; wl = Date.now() + 1100; go(stop + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (locked()) return;
    if (['ArrowDown', 'PageDown'].includes(e.key)) { go(stop + 1); e.preventDefault(); }
    else if (['ArrowUp', 'PageUp'].includes(e.key)) { go(stop - 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { const m = maxYaw(); yaw = clamp(yaw + (e.key === 'ArrowLeft' ? .06 : -.06), -m, m); dirty = true; kick_(); }
  });
  hint.addEventListener('click', () => go(stop + 1));
  if (vbtn && window.WalkPlayer) vbtn.addEventListener('click', () => { const on = !window.WalkPlayer.isVoice(); window.WalkPlayer.setVoice(on); vbtn.setAttribute('aria-pressed', on); if (on) window.WalkPlayer.speak(SAY[stop]); });
  else if (vbtn) vbtn.remove();

  function openProject(slug, el) {
    let o = {}; if (el) { const b = el.getBoundingClientRect(); o = { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2) }; }
    window.WalkPlayer.open(slug, { origin: o, onNext: (n) => openProject(n.slug) });
  }
  lobby.addEventListener('click', (e) => {
    const a = e.target.closest('.hot:not(.explore3d),.stoplist a'); if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); if (moved > 8) { moved = 0; return; }
    openProject(a.dataset.slug, a.classList.contains('hot') ? a : null);
  });

  /* ---------- start: the guide walks in ---------- */
  function playWalk() {
    mix = 0; tween(() => mix, setMix, 1, 5200, ease, 900);
    [intro].forEach((el) => { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; });
    dirty = true; kick_();
  }
  $('replay').addEventListener('click', () => { if (stop !== 0) { stop = 0; cz = 0; tweens = []; hud(); } playWalk(); });

  resize();
  const m = /stop=(\d)/.exec(location.hash); const start = m ? clamp(+m[1], 0, 3) : 0;
  stop = start; cz = STOPS[start] - (start ? 0 : 0.5); mix = start ? 0 : 0; hud(); render();
  const loader_ = $('loader'); loader_.classList.add('done'); setTimeout(() => loader_.remove(), 1300);
  tween(() => cz, setCz, STOPS[start], 2600);     // arrival: a short forward drift into the hall
  if (start === 0) playWalk();
  window.RWLobby = { go, getStop: () => stop };
}
