/* Three.js showroom.
   The supplied bright render (crimson ceiling, velvet frames, gold-framed end wall) is lifted into 3D with a depth model of the
   hall (one-point perspective: floor, ceiling, side walls, end wall), so the camera really travels down it.

   MAYLA, the guide, is a separate animated character standing IN that 3D space (not part of the picture):
   cut out from the two supplied photos (front + back view), placed on the floor at the right depth/scale, with a procedural
   catwalk: hip sway, counter-swaying shoulders, bob, alternating foot lift and cross-step, swaying hem, flowing hair.
   She walks toward you at the entrance (front view), turns, and leads the way (back view) when you walk or press Auto-walk;
   at the end of the hall she turns to face you again. A soft shadow and a faint floor reflection ground her.

   MOVEMENT IS CONTINUOUS: drag / scroll / hold arrow keys or W-S / the scrubber / Auto-walk move one camera along the hall with
   easing and inertia. Looking around: drag sideways, arrow left/right, mouse parallax and, on phones, the gyroscope
   (DeviceOrientation; iOS asks permission through the "Tilt to look" button). If WebGL or this module fails, lobby.js takes over. */
import * as THREE from '../vendor/three.module.min.js';

const S = window.SITE, base = window.SITE_BASE || '';
const $ = (id) => document.getElementById(id);
const lobby = $('lobby');
const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const lerp = (a, b, t) => a + (b - a) * t;

function fallback(err) {
  console.warn('3D lobby unavailable, using CSS version', err);
  const c = $('gl'); if (c) c.remove(); lobby.classList.remove('gl-on');
  const s = document.createElement('script'); s.src = base + 'assets/js/lobby.js'; document.body.appendChild(s);
}

try { await start(); } catch (e) { fallback(e); }

async function start() {
  /* ---------- the model of the hall (pixels of the 2400x1016 render) ---------- */
  const W = 2400, H = 1016;
  const VP = { x: 1144, y: 530 };                  // vanishing point
  const EW = { hw: 258, up: 194, down: 66 };       // half sizes of the end wall as seen in the render
  const ZEND = 6;                                  // hall length in "hall widths" (hall half-width = 0.5)
  const F = 12 * EW.hw;                            // focal length (px) so the hall is exactly 1 unit wide at the end wall
  const ZMAX = 3.0;                                // how far the camera may walk
  const FLOORY = -ZEND * EW.down / F;              // height of the floor in world units
  const FRAMES = [                                 // outer rectangles of the six frames [x0, y0, x1, y1] in render pixels; pair = 0 big, 1 middle, 2 far
    { px: [74, 314, 542, 882], slug: 'menswear-store-trichy', pair: 0 },
    { px: [586, 374, 798, 706], slug: 'food-court', pair: 1 },
    { px: [806, 418, 966, 636], slug: 'ice-cream-hub', pair: 2 },
    { px: [1314, 416, 1478, 638], slug: 'olive-bedroom', pair: 2 },
    { px: [1488, 372, 1724, 716], slug: 'walk-in-wardrobe', pair: 1 },
    { px: [1768, 288, 2308, 878], slug: 'villa-living-tv-unit', pair: 0 },
  ];
  const bySlug = {}; S.projects.forEach((p) => { bySlug[p.slug] = p; });

  function depth(px, py) {
    const dx = Math.abs(px - VP.x), dy = py - VP.y; let z = ZEND;
    if (dx > EW.hw) z = Math.min(z, ZEND * EW.hw / dx);
    const hy = dy > 0 ? EW.down : EW.up;
    if (Math.abs(dy) > hy) z = Math.min(z, ZEND * hy / Math.abs(dy));
    for (const f of FRAMES) if (px >= f.px[0] && px <= f.px[2] && py >= f.px[1] && py <= f.px[3]) { z *= 0.93; break; }
    return z;
  }
  const to3 = (px, py, out) => { const z = depth(px, py); return out.set((px - VP.x) / F * z, -(py - VP.y) / F * z, -z); };

  /* ---------- renderer, textures, hall mesh ---------- */
  const canvas = document.createElement('canvas'); canvas.id = 'gl'; lobby.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xfbf6ec);
  const loader = new THREE.TextureLoader();
  const load = (u) => new Promise((res, rej) => loader.load(u, res, undefined, rej));
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const [plate, mFront, mBack] = await Promise.all([
    load(base + 'assets/img/lobby-far.jpg?v=4'), load(base + 'assets/img/mayla-front.webp?v=1'), load(base + 'assets/img/mayla-back.webp?v=1'),
  ]);
  [plate, mFront, mBack].forEach((t) => { t.anisotropy = aniso; });

  // the mesh runs past the bottom of the picture so the floor keeps going to the bottom of the screen (the last picture row is stretched)
  const PYMAX = H + 360, NX = 240, NY = 128, pos3 = new Float32Array((NX + 1) * (NY + 1) * 3), uvs = new Float32Array((NX + 1) * (NY + 1) * 2), exts = new Float32Array((NX + 1) * (NY + 1)), idx = [];
  const tmp = new THREE.Vector3();
  for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
    const k = j * (NX + 1) + i, px = i / NX * W, py = j / NY * PYMAX;
    to3(px, py, tmp); pos3.set([tmp.x, tmp.y, tmp.z], k * 3); uvs.set([i / NX, 1 - Math.min(py, H - 1) / H], k * 2);
    exts[k] = Math.max(0, (py - H) / 360);                                   // 0 inside the picture, 1 at the far bottom edge
    if (i < NX && j < NY) { const a = k, b = k + 1, c = k + NX + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos3, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geo.setAttribute('ext', new THREE.BufferAttribute(exts, 1)); geo.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTex: { value: plate }, uGlow: { value: 0 } },
    vertexShader: 'attribute float ext; varying vec2 vUv; varying float vExt; void main(){ vUv=uv; vExt=ext; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `
      uniform sampler2D uTex; uniform float uGlow; varying vec2 vUv; varying float vExt;
      void main(){
        // the render has a header strip baked in (covered by the real header): rebuild it from the ceiling just below
        float top = step(0.926, vUv.y);
        vec3 c = texture2D(uTex, vUv - vec2(0.0, 0.085 * top)).rgb;
        c = mix(c, vec3(0.984, 0.965, 0.925), smoothstep(0.0, 0.75, vExt));      // the extended floor fades softly into the cream page
        c += vec3(0.20, 0.03, 0.04) * uGlow * smoothstep(0.55, 0.0, distance(vUv, vec2(0.477, 0.52)));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(geo, mat));
  const camera = new THREE.PerspectiveCamera(20, 2.36, 0.05, 30);
  lobby.classList.add('gl-on');

  /* ---------- MAYLA: the guide, animated in 3D space ---------- */
  const MAYLA_H = 0.19;                                           // 1.7 m person in a hall that is 1 unit (~10 m) wide
  const VIEWS = {                                                 // per photo: aspect, where the hem is (v from the bottom), where the legs part (u)
    front: { tex: mFront, aspect: 491 / 1500, hem: 0.326, split: 0.33 },
    back: { tex: mBack, aspect: 470 / 1500, hem: 0.326, split: 0.48 },
  };
  const maylaVert = `
    uniform float uPhase, uW, uTime, uHem, uSplit; varying vec2 vUv;
    void main(){
      vUv = uv; vec3 p = position; float v = uv.y, u = uv.x, s = sin(uPhase);
      // hips swing side to side, shoulders counter-swing, a gentle bob that peaks mid-stride
      p.x += s * 0.034 * uW * smoothstep(0.12, 0.40, v) * (1.0 - smoothstep(0.62, 0.90, v));
      p.x -= s * 0.016 * uW * smoothstep(0.55, 0.92, v);
      p.y += abs(s) * 0.006 * uW;
      // legs: alternate lift + cross-step, strongest at the feet
      float legZone = 1.0 - smoothstep(uHem - 0.06, uHem + 0.02, v);
      float foot = pow(clamp(1.0 - v / uHem, 0.0, 1.0), 1.15);
      float right = smoothstep(uSplit - 0.05, uSplit + 0.05, u);
      float lift = mix(max(0.0, sin(uPhase + 3.14159)), max(0.0, sin(uPhase)), right);
      p.y += lift * 0.030 * uW * legZone * foot;
      p.x += mix(sin(uPhase + 3.14159), sin(uPhase), right) * 0.020 * uW * legZone * foot;
      // the dress hem swings a beat after the hips
      p.x += sin(uPhase - 0.8) * 0.030 * uW * smoothstep(uHem - 0.04, uHem + 0.02, v) * (1.0 - smoothstep(uHem + 0.04, uHem + 0.18, v));
      // long hair and the ribbon flow; idle breathing when she stands
      p.x += sin(uTime * 2.2 + v * 9.0) * 0.006 * smoothstep(0.42, 0.72, v) * (1.0 - smoothstep(0.82, 0.92, v)) * (0.4 + 0.6 * uW);
      p.y += sin(uTime * 1.3) * 0.0025 * (1.0 - uW) * smoothstep(0.3, 0.8, v);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`;
  const maylaFrag = `
    uniform sampler2D uTex; uniform float uRefl; varying vec2 vUv;
    void main(){
      vec4 t = texture2D(uTex, vUv);
      float a = smoothstep(0.30, 0.92, t.a);                       // tighten the matte edge
      if (uRefl > 0.5) a *= 0.26 * (1.0 - smoothstep(0.0, 0.34, vUv.y));
      if (a < 0.01) discard;
      gl_FragColor = vec4(t.rgb * vec3(1.0, 0.985, 0.97), a);
    }`;
  const mkMat = (refl) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: maylaVert, fragmentShader: maylaFrag,
    uniforms: { uTex: { value: mFront }, uPhase: { value: 0 }, uW: { value: 0 }, uTime: { value: 0 }, uHem: { value: 0.326 }, uSplit: { value: 0.33 }, uRefl: { value: refl } },
  });
  const maylaMat = mkMat(0), reflMat = mkMat(1);
  const quad = new THREE.PlaneGeometry(1, 1, 22, 70);
  const mayla = new THREE.Mesh(quad, maylaMat); mayla.renderOrder = 3;
  const reflection = new THREE.Mesh(quad, reflMat); reflection.renderOrder = 2;          // mirrored, faded copy on the glossy floor
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(30,8,10,.55)'); r.addColorStop(1, 'rgba(30,8,10,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1;
  scene.add(shadow, reflection, mayla);

  const M = { z: 4.45, side: 'front', fromSide: 'front', pivot: 1, phase: 0, w: 0, intro: { on: true, t0: 0, dur: 12000 }, lastZ: 4.45 };
  const setSide = (s) => { const v = VIEWS[s]; maylaMat.uniforms.uTex.value = v.tex; reflMat.uniforms.uTex.value = v.tex; [maylaMat, reflMat].forEach((m) => { m.uniforms.uHem.value = v.hem; m.uniforms.uSplit.value = v.split; }); };
  function faceSide(s) { if (s === M.side && M.pivot >= 1) return; if (s !== M.side) { M.fromSide = M.side; M.side = s; M.pivot = 0; } }
  function placeMayla(dt, time) {
    // facing + pivot (a quick turn on the spot: the figure narrows to the side, swaps view, widens again)
    if (M.pivot < 1) M.pivot = Math.min(1, M.pivot + dt / (reduce ? 0.01 : 0.85));
    const shown = M.pivot < 0.5 ? M.fromSide : M.side; if (setSide._cur !== shown) { setSide(shown); setSide._cur = shown; }
    const v = VIEWS[shown], flipW = Math.max(0.12, Math.abs(Math.cos(M.pivot * Math.PI)));
    const wUnits = MAYLA_H * v.aspect * flipW;
    // gait
    const gaitRate = 2.1 * (0.4 + 0.6 * M.w);                      // slow, deliberate steps
    if (M.w > 0.03) M.phase += dt * gaitRate;
    [maylaMat, reflMat].forEach((m) => { m.uniforms.uPhase.value = M.phase; m.uniforms.uW.value = M.w * (M.pivot < 1 ? 0.3 : 1); m.uniforms.uTime.value = time; });
    const x = 0;
    mayla.scale.set(wUnits, MAYLA_H, 1); mayla.position.set(x, FLOORY + MAYLA_H / 2, -M.z);
    reflection.scale.set(wUnits, -MAYLA_H, 1); reflection.position.set(x, FLOORY - MAYLA_H / 2, -M.z);
    const sw = 0.075 + 0.02 * M.w; shadow.scale.set(sw, sw * 0.55, 1); shadow.position.set(x, FLOORY + 0.0006, -M.z);
  }

  /* ---------- state ---------- */
  const SAY = [
    'Welcome! I am Mayla, your guide. Walk with me down the hall, and tap any frame to step inside a project.',
    'Here is our second pair. Tap a frame to look inside.',
    'The last pair before the end of the hall. Tap one to explore.',
    'That is the showroom! Book a consultation and let us design your space.',
  ];
  const NAMES = ['Entrance', 'Second pair', 'Third pair', 'The end of the hall'];
  const idxOf = (z) => (z < 0.65 ? 0 : z < 1.8 ? 1 : z < 2.65 ? 2 : 3);

  let pos = -0.45, target = 0, fling = 0, auto = false, keyDir = 0;     // continuous walk along the hall
  let dragYaw = 0, gyroYaw = 0, gyroYawT = 0, gyroPitch = 0, gyroPitchT = 0, gyroOn = false;
  let parX = 0, parY = 0, tgtX = 0, tgtY = 0, speed = 0;
  let W_ = 0, H_ = 0, moved = 0, cur = -1, running = false, last = 0, scrubbing = false, tweens = [], clock = 0;

  const tween = (get, set, to, dur, delay = 0) => {
    tweens = tweens.filter((t) => t.set !== set);
    if (reduce) { set(to); wake(); return; }
    tweens.push({ from: get(), to, dur, set, t0: performance.now() + delay }); wake();
  };
  function wake() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }

  const HFOV = 2 * Math.atan((W / 2) / F), VFOV = 2 * Math.atan((H / 2) / F), IMG_ASPECT = W / H;
  function resize() {
    W_ = lobby.clientWidth; H_ = lobby.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, W_ < 700 ? 1.75 : 2)); renderer.setSize(W_, H_, false);
    const a = W_ / H_; camera.aspect = a; lobby.classList.toggle('portrait', a < 1.05);
    // ultra-wide render: fit the width on wide screens, the height on mid screens, and in portrait show ~26 degrees of the hall (cream above and below)
    // portrait: the hall band fills ~62% of the screen height (the centre aisle, end wall and Mayla), project chips replace the off-screen side frames
    const fv = a >= IMG_ASPECT ? 2 * Math.atan(Math.tan(HFOV / 2) / a) : a >= 1 ? VFOV : 2 * Math.atan(Math.tan(VFOV / 2) / 0.62);
    camera.userData.baseFov = fv * 180 / Math.PI;
    camera.updateProjectionMatrix(); wake();
  }
  window.addEventListener('resize', resize);
  const maxYaw = () => {
    const viewH = 2 * Math.atan(Math.tan(camera.userData.baseFov * Math.PI / 360) * camera.aspect);
    return Math.max(0, (HFOV - viewH) / 2) * 0.8;
  };

  /* ---------- hotspots: DOM anchors that follow the projected frames ---------- */
  const hotsEl = $('hots3d');
  const anchors = FRAMES.map((f) => {
    const p = bySlug[f.slug], a = document.createElement('a');
    a.className = 'hot'; a.href = base + 'projects/' + p.slug + '.html'; a.dataset.slug = p.slug;
    a.dataset.label = p.name + ' · ' + p.typeLabel; a.setAttribute('aria-label', p.name + ', ' + p.typeLabel);
    hotsEl.appendChild(a); return { el: a, px: f.px, pair: f.pair };
  });

  const v3 = new THREE.Vector3();
  function projectBox(px) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, ok = true;
    [[px[0], px[1]], [px[2], px[1]], [px[2], px[3]], [px[0], px[3]]].forEach(([x, y]) => {
      to3(x, y, v3); v3.applyMatrix4(camera.matrixWorldInverse);
      if (v3.z > -0.12) { ok = false; return; }
      v3.applyMatrix4(camera.projectionMatrix);
      const sx = (v3.x + 1) / 2 * W_, sy = (1 - v3.y) / 2 * H_;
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
      el.classList.toggle('on', a.pair === pair);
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
    if (auto) { fling = 0; markUsed(); M.intro.on = false; wake(); }
  }
  const walkTo = (z) => { target = clamp(z, 0, ZMAX); wake(); };

  /* ---------- the frame loop ---------- */
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), eu = new THREE.Euler(), zee = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();

  function frame(now) {
    if (document.body.classList.contains('player-open')) { running = false; return; }
    const dt = clamp((now - last) / 1000 || 0.016, 0.001, 0.05); last = now; clock += dt;
    let busy = false;

    tweens = tweens.filter((t) => {
      if (now < t.t0) { busy = true; return true; }
      const p = clamp((now - t.t0) / t.dur, 0, 1); t.set(t.from + (t.to - t.from) * ease(p)); if (p < 1) { busy = true; return true; } return false;
    });

    if (keyDir) { target += keyDir * 0.8 * dt; auto && setAuto(false); markUsed(); M.intro.on = false; busy = true; }
    if (auto) { target += 0.33 * dt; busy = true; if (target >= ZMAX) { target = ZMAX; setAuto(false); } }
    if (Math.abs(fling) > 0.01) { target += fling * dt; fling *= Math.pow(0.05, dt); busy = true; } else fling = 0;
    target = clamp(target, 0, ZMAX);

    const prev = pos, k = reduce ? 1 : 1 - Math.exp(-dt * 5.5);
    pos += (target - pos) * k; if (Math.abs(target - pos) < 0.0004) pos = target; else busy = true;
    speed += (clamp((pos - prev) / dt, -2, 2) - speed) * Math.min(1, dt * 8);

    // MAYLA: walks in from the far end, then leads the way ahead of the camera, and turns to face you at the end of the hall
    const nowMs = performance.now();
    if (M.intro.on) {
      if (!M.intro.t0) M.intro.t0 = nowMs + 900;
      const p = clamp((nowMs - M.intro.t0) / M.intro.dur, 0, 1);
      M.z = lerp(4.45, 1.7, reduce ? 1 : ease(p)); M.w = p > 0 && p < 1 ? 1 : 0; faceSide('front');
      if (p >= 1) M.intro.on = false;
      busy = true;
    } else {
      const zT = clamp(pos + 1.7, 1.7, 4.55), prevZ = M.z;
      M.z += (zT - M.z) * (1 - Math.exp(-dt * 1.6));
      const sp = Math.abs(M.z - prevZ) / dt, wT = clamp(sp * 5.5, 0, 1);
      M.w += (wT - M.w) * Math.min(1, dt * 4);
      faceSide(pos < 0.12 || pos > ZMAX - 0.12 ? 'front' : 'back');
      if (Math.abs(zT - M.z) > 0.002 || M.w > 0.03) busy = true;
    }
    placeMayla(dt, clock); busy = true;

    // look around + parallax (smoothed)
    const dx = tgtX - parX, dy = tgtY - parY; if (Math.abs(dx) > .001 || Math.abs(dy) > .001) { parX += dx * Math.min(1, dt * 6); parY += dy * Math.min(1, dt * 6); busy = true; }
    if (gyroOn && gotSensor) { gyroYaw += (gyroYawT - gyroYaw) * Math.min(1, dt * 9); gyroPitch += (gyroPitchT - gyroPitch) * Math.min(1, dt * 9); busy = true; }

    const i = idxOf(pos); if (i !== cur) hud(i);
    if (!scrubbing) { range.value = Math.round(pos / ZMAX * 1000); }
    range.style.setProperty('--fill', (pos / ZMAX * 100).toFixed(1) + '%');

    render();
    if (busy || keyDir || auto) requestAnimationFrame(frame); else running = false;
  }
  // the lobby sleeps while a walkthrough is open, and wakes when it closes
  new MutationObserver(() => { if (!document.body.classList.contains('player-open')) wake(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  function render() {
    const m = maxYaw(), yaw = clamp(dragYaw + gyroYaw, -m, m);
    const sway = reduce ? 0 : Math.sin(pos * 13) * 0.006 * clamp(Math.abs(speed) * 2, 0, 1);
    camera.fov = (camera.userData.baseFov || 20) + (reduce ? 0 : clamp(Math.abs(speed), 0, 1.2) * 0.9);
    camera.position.set(parX * (gyroOn ? 0.14 : 0.05), parY * 0.03 + sway, -pos);
    camera.rotation.set(-parY * 0.012 + clamp(-gyroPitch * 0.5, -0.12, 0.12), yaw - parX * (gyroOn ? 0.02 : 0.018), sway * 1.5, 'YXZ');
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    mat.uniforms.uGlow.value = smooth(2.2, 3.0, pos) * 0.6;
    renderer.render(scene, camera); placeAnchors();
  }

  /* ---------- input: continuous walking ---------- */
  const locked = () => document.body.classList.contains('player-open');
  const REACH = 2.1;                       // dragging one screen height walks this far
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
      target = clamp(sTarget - dy / H_ * REACH, 0, ZMAX); M.intro.on = false;
      const t = performance.now(); if (t - lt > 16) { vy = vy * .6 + ((e.clientY - ly) / (t - lt)) * .4; ly = e.clientY; lt = t; }
      markUsed(); wake();
    } else if (axis === 'x') { const m = maxYaw(); dragYaw = clamp(sYaw + dx / W_ * (m * 2.2), -m, m); wake(); }
  });
  const release = () => {
    if (!dragging) return; dragging = false;
    if (axis === 'y' && performance.now() - lt < 90) fling = clamp(-vy * 1000 / H_ * REACH * 0.9, -2, 2);
    wake();
  };
  window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);

  lobby.addEventListener('wheel', (e) => {
    if (locked()) return;
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1); auto && setAuto(false); fling = 0; M.intro.on = false;
    target = clamp(target + d * 0.00115, 0, ZMAX); markUsed(); wake();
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

  range.addEventListener('input', () => { scrubbing = true; auto && setAuto(false); fling = 0; M.intro.on = false; walkTo(range.value / 1000 * ZMAX); markUsed(); });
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
    gyroOn = on; gotSensor = false;
    gbtn.setAttribute('aria-pressed', on); gbtn.textContent = on ? 'Tilt: on' : 'Tilt to look';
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
  const stoplist = $('stoplist'); if (stoplist) $('hud').insertBefore(stoplist, $('hud').firstChild);   // phones: project chips sit in the bottom panel
  lobby.addEventListener('click', (e) => {
    const a = e.target.closest('.hot,.stoplist a'); if (!a) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault(); if (moved > 10) { moved = 0; return; }
    openProject(a.dataset.slug, a.classList.contains('hot') ? a : null);
  });

  /* ---------- start: Mayla walks in ---------- */
  function playWalk() {
    M.intro.on = true; M.intro.t0 = 0; M.z = 4.45; M.pivot = 1; M.side = 'front'; M.fromSide = 'front'; M.w = 0;
    const el = intro; el.style.opacity = ''; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    wake();
  }
  // once the tagline has faded in, hand its opacity to CSS so it can fade out again as we walk away
  intro.addEventListener('animationend', () => { intro.style.animation = 'none'; intro.style.opacity = '1'; });
  $('replay').addEventListener('click', () => { auto && setAuto(false); fling = 0; walkTo(0); playWalk(); });

  resize();
  const m0 = /stop=(\d)/.exec(location.hash);
  const start0 = m0 ? [0, 0, 1.3, 2.3, ZMAX][clamp(+m0[1], 1, 4)] : 0;    // #stop=1..4 comes from "Back to the lobby" in a walkthrough
  pos = start0 ? start0 : -0.45; target = start0; cur = -1; hud(idxOf(start0));
  if (start0) { M.intro.on = false; M.z = clamp(start0 + 1.7, 1.7, 4.55); M.side = M.fromSide = start0 > ZMAX - 0.12 ? 'front' : 'back'; M.pivot = 1; }
  setSide(M.side); setSide._cur = M.side; placeMayla(0.016, 0); render();
  const ld = $('loader'); ld.classList.add('done'); setTimeout(() => ld.remove(), 1300);
  wake();
  window.RWLobby = { walkTo, getPos: () => pos, setGyro, getLook: () => ({ yaw: dragYaw + gyroYaw, parX }), mayla: M };   // handy for debugging
}
