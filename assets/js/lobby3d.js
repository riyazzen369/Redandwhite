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
import { buildHall } from './hall3d.js?v=4';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../vendor/meshopt_decoder.js';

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
  const aniso = Math.min(innerWidth < 700 ? 4 : 8, renderer.capabilities.getMaxAnisotropy());
  // nothing blocks the start: the flat render and the photo guide are only fetched if they are needed (fallbacks), everything else streams in behind the scene
  const wantPlate = /[?&]plate=1/.test(location.search);
  const plate = wantPlate ? loader.load(base + 'assets/img/lobby-far.jpg?v=4') : new THREE.Texture();
  const mFront = new THREE.Texture(), mBack = new THREE.Texture();
  plate.anisotropy = aniso;
  let puppetLoaded = false;
  function loadPuppet() { if (puppetLoaded) return; puppetLoaded = true; [[mFront, 'mayla-front'], [mBack, 'mayla-back']].forEach(([t, n]) => loader.load(base + 'assets/img/' + n + '.webp?v=1', (src) => { t.image = src.image; t.anisotropy = aniso; t.colorSpace = src.colorSpace; t.needsUpdate = true; })); }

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
  const scene = new THREE.Scene(); const plateMesh = new THREE.Mesh(geo, mat); scene.add(plateMesh);
  const camera = new THREE.PerspectiveCamera(20, 2.36, 0.05, 30);
  lobby.classList.add('gl-on');
  // the hall as real 3D geometry (hall3d.js). If it cannot be built, the lifted render above is used instead (add ?flat=1 to force it).
  let hall = null;
  if (!/[?&]plate=1/.test(location.search)) { try { hall = await buildHall(THREE, { FLOORY, ZEND, base, aniso, projects: S.projects }); } catch (e) { console.warn('3D hall unavailable, using the lifted render', e); } }
  if (hall) { plateMesh.visible = false; scene.add(hall.group); scene.fog = new THREE.FogExp2(0xe6d8c6, 0.075); renderer.setClearColor(0xe6d8c6); lobby.classList.add('real3d');
    try { const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(scene, 0.05, 0.05, 40).texture; pm.dispose(); } catch (e) { console.warn('no environment map', e); } }

  /* ---------- MAYLA: the guide, animated in 3D space ---------- */
  const MAYLA_H = 0.19;                                           // 1.7 m person in a hall that is 1 unit (~10 m) wide
  const VIEWS = {                                                 // per photo: aspect, where the hem is (v from the bottom), where the legs part (u)
    front: { tex: mFront, aspect: 491 / 1500, hem: 0.326, split: 0.33 },
    back: { tex: mBack, aspect: 470 / 1500, hem: 0.326, split: 0.48 },
  };
  const maylaVert = `
    uniform float uPhase, uW, uTime, uHem, uSplit, uDir; varying vec2 vUv;
    void main(){
      vUv = uv; vec3 p = position; float v = uv.y, u = uv.x, s0 = sin(uPhase);
      // body: hips push toward the standing leg, shoulders counter-swing, and the body rises mid-stance / dips when both feet are down
      float hipsZone = smoothstep(0.12, 0.40, v) * (1.0 - smoothstep(0.62, 0.90, v));
      p.x += s0 * 0.034 * uW * hipsZone;
      p.x -= s0 * 0.016 * uW * smoothstep(0.55, 0.92, v);
      p.y += (1.0 - abs(s0)) * 0.010 * uW * smoothstep(0.08, 0.34, v);
      // legs, one step at a time: each leg swings forward/back (sin) and is lifted off the floor while it swings forward (cos > 0)
      float legZone = 1.0 - smoothstep(uHem - 0.06, uHem + 0.02, v);
      float foot = pow(clamp(1.0 - v / uHem, 0.0, 1.0), 1.1);
      float right = smoothstep(uSplit - 0.05, uSplit + 0.05, u);
      float phL = mix(uPhase + 3.14159, uPhase, right);
      float swing = sin(phL), lift = max(0.0, cos(phL));
      p.y += lift * 0.058 * uW * legZone * foot;                    // the swinging foot rises ~10 cm
      p.y += swing * uDir * 0.016 * uW * legZone * foot;            // the leading foot is farther away (walking off) or nearer (coming toward you)
      p.x += swing * 0.016 * uW * legZone * foot;                   // cat-walk: the feet cross the centre line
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
    uniforms: { uTex: { value: mFront }, uPhase: { value: 0 }, uW: { value: 0 }, uTime: { value: 0 }, uHem: { value: 0.326 }, uSplit: { value: 0.33 }, uDir: { value: 1 }, uRefl: { value: refl } },
  });
  const maylaMat = mkMat(0), reflMat = mkMat(1);
  const quad = new THREE.PlaneGeometry(1, 1, 22, 70);
  const mayla = new THREE.Mesh(quad, maylaMat); mayla.renderOrder = 3;
  const reflection = new THREE.Mesh(quad, reflMat); reflection.renderOrder = 2;          // mirrored, faded copy on the glossy floor
  const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(30,8,10,.55)'); r.addColorStop(1, 'rgba(30,8,10,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.renderOrder = 1;
  scene.add(shadow, reflection, mayla);

  // her tablet: a small glowing tablet that appears in front of her when she is about to show you something
  const tabletTex = (() => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 360; const g = c.getContext('2d');
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    g.fillStyle = '#17161a'; rr(4, 4, 504, 352, 34); g.fill();                              // bezel
    g.strokeStyle = '#b9b4ad'; g.lineWidth = 4; rr(4, 4, 504, 352, 34); g.stroke();        // aluminium edge
    const sg = g.createLinearGradient(0, 24, 0, 336); sg.addColorStop(0, '#fffaf0'); sg.addColorStop(1, '#f1e4cf');
    g.fillStyle = sg; rr(26, 26, 460, 308, 14); g.fill();
    g.fillStyle = '#8e1b24'; g.fillRect(26, 26, 460, 56);                                  // header bar
    g.fillStyle = '#fff6e2'; g.font = '600 26px Arial'; g.fillText('THE RED AND WHITE', 46, 63);
    [[46, 12], [188, 350], [330, 28]].forEach(([x, h]) => { const gr = g.createLinearGradient(x, 108, x + 128, 218); gr.addColorStop(0, `hsl(${h} 60% 82%)`); gr.addColorStop(1, `hsl(${h} 50% 62%)`); g.fillStyle = gr; rr(x, 108, 128, 110, 10); g.fill(); });
    g.fillStyle = '#2b2926'; g.fillRect(46, 242, 300, 14); g.fillRect(46, 268, 200, 12);
    g.fillStyle = '#ffd34d'; rr(46, 292, 190, 30, 15); g.fill();
    return new THREE.CanvasTexture(c);
  })();
  const tablet = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.703), new THREE.MeshBasicMaterial({ map: tabletTex, transparent: true, depthWrite: false }));
  tablet.renderOrder = 4; tablet.visible = false; scene.add(tablet);

  const STRIDE = 0.24;                                           // ground covered per full walking cycle (two steps): a long, graceful catwalk stride
  const START_Z = 4.45;                                           // where she enters (the far end of the hall is at ~4.5): a shorter walk-in
  const M = { z: START_Z, side: 'front', fromSide: 'front', pivot: 1, phase: 0, w: 0, tablet: 0, lastZ: START_Z };
  const setSide = (s) => { const v = VIEWS[s]; maylaMat.uniforms.uTex.value = v.tex; reflMat.uniforms.uTex.value = v.tex; [maylaMat, reflMat].forEach((m) => { m.uniforms.uHem.value = v.hem; m.uniforms.uSplit.value = v.split; }); };
  function faceSide(s) { if (s === M.side && M.pivot >= 1) return; if (s !== M.side) { M.fromSide = M.side; M.side = s; M.pivot = 0; } }
  function placeMayla(dt, time) {
    // facing + pivot (a quick turn on the spot: the figure narrows to the side, swaps view, widens again)
    if (M.pivot < 1) M.pivot = Math.min(1, M.pivot + dt / (reduce ? 0.01 : 0.85));
    const shown = M.pivot < 0.5 ? M.fromSide : M.side; if (setSide._cur !== shown) { setSide(shown); setSide._cur = shown; }
    const v = VIEWS[shown], flipW = Math.max(0.12, Math.abs(Math.cos(M.pivot * Math.PI)));
    const wUnits = MAYLA_H * v.aspect * flipW;
    // gait: one full cycle (two steps) per STRIDE of ground covered, so her feet never slide; the step amplitude follows her speed
    let dz = Math.abs(M.z - M.lastZ); M.lastZ = M.z;
    if (dz > 0.3) dz = 0;                                          // a teleport (cut back to the entrance), not a step: do not spin the legs
    if (dz > 1e-5) M.phase += dz / STRIDE * Math.PI * 2;
    const spd = dt > 0 ? dz / dt : 0; M.w += (clamp(spd / 0.07, 0, 1) - M.w) * Math.min(1, dt * 5);
    const dir = shown === 'back' ? 1 : -1;
    [maylaMat, reflMat].forEach((m) => { m.uniforms.uPhase.value = M.phase; m.uniforms.uW.value = M.w * (M.pivot < 1 ? 0.3 : 1); m.uniforms.uTime.value = time; m.uniforms.uDir.value = dir; });
    const x = 0;
    mayla.scale.set(wUnits, MAYLA_H, 1); mayla.position.set(x, FLOORY + MAYLA_H / 2, -M.z);
    reflection.scale.set(wUnits, -MAYLA_H, 1); reflection.position.set(x, FLOORY - MAYLA_H / 2, -M.z);
    const sw = 0.075 + 0.02 * M.w; shadow.scale.set(sw, sw * 0.55, 1); shadow.position.set(x, FLOORY + 0.0006, -M.z);
    // the tablet pops up in front of her (springy), only while she faces you
    if (gm) { mayla.visible = false; reflection.visible = false; tablet.visible = false; gm.step(dt, spd); return; }
    if (glbState === 'loading') { mayla.visible = false; reflection.visible = false; tablet.visible = false; return; }          // nobody on stage until the 3D Layla (or the photo guide) is ready
    mayla.visible = true;
    const tv = M.tablet > 0.01 && shown === 'front' && M.pivot >= 1; tablet.visible = tv;
    if (tv) {
      const t = M.tablet, c1 = 1.70158, k = 1 + (c1 + 1) * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2), tw = MAYLA_H * 0.26 * k;
      tablet.scale.set(tw, tw, 1); tablet.rotation.x = -0.3;
      tablet.position.set(0.004, FLOORY + MAYLA_H * 0.40 + Math.sin(time * 2.2) * 0.0012, -(M.z - 0.006));
    }
  }

  /* ---------- MAYLA as a real rigged 3D model (assets/models/mayla.glb); the photo puppet above is the fallback ---------- */
  /* the hoverboard: glossy crimson dog-bone body, two black wheels with silver rims, red wheel arches, black grip pads, glow strips. Built in metres, scaled by U (scene units per metre). */
  function buildHoverboard(U) {
    const group = new THREE.Group(), body = new THREE.Group(); group.add(body); body.scale.setScalar(U);
    const red = new THREE.MeshPhysicalMaterial({ color: 0xc8101f, roughness: 0.24, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1, emissive: 0x2c0006, side: THREE.DoubleSide, envMapIntensity: 1.3 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.6, metalness: 0.15 });
    const tyre = new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.95 });
    const rim = new THREE.MeshStandardMaterial({ color: 0xd4d4da, roughness: 0.3, metalness: 0.85 });
    const L = 0.30, W = 0.118, w = 0.064;                                    // half length, half width across the pads, half width at the waist
    const sh = new THREE.Shape();
    sh.moveTo(-L, -W * 0.55); sh.bezierCurveTo(-L, -W, -0.2, -W, -0.12, -W); sh.bezierCurveTo(-0.065, -W, -0.05, -w, 0, -w);
    sh.bezierCurveTo(0.05, -w, 0.065, -W, 0.12, -W); sh.bezierCurveTo(0.2, -W, L, -W, L, -W * 0.55);
    sh.lineTo(L, W * 0.55); sh.bezierCurveTo(L, W, 0.2, W, 0.12, W); sh.bezierCurveTo(0.065, W, 0.05, w, 0, w);
    sh.bezierCurveTo(-0.05, w, -0.065, W, -0.12, W); sh.bezierCurveTo(-0.2, W, -L, W, -L, W * 0.55); sh.closePath();
    const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.014, bevelSegments: 5, curveSegments: 28 }); bg.rotateX(-Math.PI / 2);
    const bodyMesh = new THREE.Mesh(bg, red); bodyMesh.position.y = 0.075; body.add(bodyMesh);
    const TOP = 0.075 + 0.045 + 0.014;                                      // the deck surface
    const padShape = (cx) => { const s = new THREE.Shape(), a = 0.095, b = 0.082, r = 0.03; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); const m = new THREE.Mesh(new THREE.ShapeGeometry(s, 10), dark); m.rotation.x = -Math.PI / 2; m.position.set(cx, TOP + 0.0016, 0); return m; };
    body.add(padShape(-0.168), padShape(0.168));
    const wheels = [], WR = 0.0825;
    [-1, 1].forEach((sd) => {
      const wg = new THREE.Group(); wg.position.set(sd * (L + 0.012), WR, 0); body.add(wg);
      const t = new THREE.Mesh(new THREE.CylinderGeometry(WR, WR, 0.075, 40), tyre); t.rotation.z = Math.PI / 2; wg.add(t);
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.079, 32), rim); r.rotation.z = Math.PI / 2; wg.add(r);
      for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.081, 0.092, 0.017), dark); sp.rotation.x = k * Math.PI / 5; wg.add(sp); }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.084, 20), dark); hub.rotation.z = Math.PI / 2; wg.add(hub);
      wheels.push(wg);
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.097, 0.097, 0.092, 40, 1, true, -Math.PI / 6, Math.PI * 4 / 3), red); arch.rotation.z = Math.PI / 2; arch.position.set(sd * (L + 0.012), WR, 0); body.add(arch);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.092, 0.012, 40, 1, false, 0, Math.PI * 2), red); cap.rotation.z = Math.PI / 2; cap.position.set(sd * (L + 0.057), WR, 0); body.add(cap);
    });
    const led = new THREE.MeshBasicMaterial({ color: 0xff4c62, fog: false });                                    // light strips along the front and back of the waist
    [-1, 1].forEach((sd) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.011, 0.005), led); m.position.set(0, 0.092, sd * (w + 0.016)); body.add(m); });
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.5), new THREE.MeshBasicMaterial({ map: glowTex, color: 0xff2b44, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.004; body.add(glow); glow.renderOrder = 2;
    return { group, wheels, glow, wheelR: WR, deck: TOP };
  }
  let gm = null, glbState = 'loading';
  async function loadGlbMayla() {
    const gltf = await new Promise((res, rej) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(base + 'assets/models/mayla.glb?v=11', res, undefined, rej));
    const root = gltf.scene, holder = new THREE.Group(); holder.add(root); root.scale.setScalar(MAYLA_H / 1.7);
    const ROUGH = { M_Skin: 0.55, M_Face: 0.58, M_Dress: 0.75, M_Hair: 0.55, M_Accessories: 0.7, M_Legwear: 0.4 };    // the packed metal/rough map exports too shiny: use clean matte values
    root.traverse((o) => {
      if (!o.isMesh) return; o.frustumCulled = false; const m = o.material; if (m.map) m.map.anisotropy = aniso;
      if (m.name === 'TabletScreen') return;
      m.metalnessMap = null; m.metalness = 0; m.roughnessMap = null; m.roughness = ROUGH[m.name] || 0.7; if (m.name === 'M_Skin' || m.name === 'M_Face') m.color.setScalar(1.0); m.envMapIntensity = m.name === 'M_Dress' ? 0.55 : 0.4; m.needsUpdate = true;      // a touch of the hall's reflections on her
    });
    const mixer = new THREE.AnimationMixer(root), act = {};
    gltf.animations.forEach((c) => { act[c.name] = mixer.clipAction(c); });
    ['Welcome', 'TabletShow'].forEach((n) => { if (act[n]) { act[n].setLoop(THREE.LoopOnce, 1); act[n].clampWhenFinished = true; } });
    const key = new THREE.PointLight(0xfff4ea, 0.55, 0.9, 1.6); holder.add(key); key.position.set(0.05, 0.18, 0.25);        // a soft warm key light that travels with her
    // she rides a red hoverboard instead of walking: ride (position + facing) > lean (pitch/roll about the ground line) > board + Layla standing on its deck
    const U = MAYLA_H / 1.7, board = buildHoverboard(U), DECK = board.deck * U;
    const ride = new THREE.Group(), lean = new THREE.Group(); ride.add(lean); lean.add(board.group, holder); holder.position.y = DECK; scene.add(ride);
    const g = { ride, lean, board, holder, mixer, act, cur: null, curFace: null, yaw: 0, key, look: 0, pitch: 0, lastZ: M.z };
    root.traverse((o) => { if (o.name === 'mixamorigHead') g.headB = o; else if (o.name === 'mixamorigNeck') g.neckB = o; });
    g.play = (name) => {
      if (g.cur === name || !act[name]) return;
      const next = act[name], prev = act[g.cur], nf = act[name + '_face'], pf = act[g.curFace];
      next.reset().setEffectiveWeight(1).fadeIn(0.3).play(); if (prev) prev.fadeOut(0.3);
      if (nf) { nf.reset().fadeIn(0.2).play(); } if (pf && pf !== nf) pf.fadeOut(0.2);
      g.cur = name; g.curFace = nf ? name + '_face' : null;
    };
    /* ---- the life layer: small procedural movements added on top of the baked clips, so she never freezes into a mannequin ----
       breathing, a slow weight shift, a wandering head, natural random blinks (sometimes double), and while she speaks: lip movement in syllables, head nods and brow raises */
    const lifeBones = new Set(), qa_ = new THREE.Quaternion(), qb_ = new THREE.Quaternion(), eu_ = new THREE.Euler();
    const bone = (n) => root.getObjectByName('mixamorig' + n);
    const B = { sp: bone('Spine'), sp1: bone('Spine1'), sp2: bone('Spine2'), hips: bone('Hips'), lsh: bone('LeftShoulder'), rsh: bone('RightShoulder'), rf: bone('RightForeArm'), hair: ['Hair1', 'Hair2', 'Hair3'].map(bone) };
    // every offset is remembered and taken off again before the next mixer update, so nothing can pile up on bones the current clip does not key
    const rot = (b, x, y, z) => { if (!b) return; eu_.set(x, y, z, 'XYZ'); const d = b.userData.dq || (b.userData.dq = new THREE.Quaternion()); d.setFromEuler(eu_); b.quaternion.multiply(d); b.userData.hasDq = true; lifeBones.add(b); };
    const unlife = () => { lifeBones.forEach((b) => { if (b.userData.hasDq) { qa_.copy(b.userData.dq).invert(); b.quaternion.multiply(qa_); b.userData.hasDq = false; } }); };
    let headMesh = null; root.traverse((o) => { if (o.isSkinnedMesh && o.morphTargetDictionary && o.morphTargetDictionary.blink !== undefined) headMesh = o; });
    const MI = headMesh ? headMesh.morphTargetDictionary : null, inf = headMesh ? headMesh.morphTargetInfluences : null;
    const life = { talk: 0, nextBlink: 1.2, blink: -1, dbl: false, syl: 0, sylT: 0, mouth: 0, nod: 0, nodT: 0, brow: 0, browT: 0, seed: Math.random() * 100 };
    const NOLIFE = /[?&]nolife/.test(location.search);       // debug flag: ?nolife=1 switches the life layer off
    const lifeLayer = (dt, t, spd) => {
      if (NOLIFE) return { nod: 0, wx: 0, wy: 0 };
      life.talk += ((sayOn ? 1 : 0) - life.talk) * Math.min(1, dt * 5);
      const br = Math.sin(t * 1.55), sw = Math.sin(t * 0.52 + life.seed), sw2 = Math.sin(t * 0.83 + 1.3 + life.seed);
      rot(B.sp2, 0.011 * br, 0, 0.004 * sw2); rot(B.sp1, 0.006 * br, 0.005 * sw, -0.008 * sw); rot(B.sp, 0, 0, 0.004 * sw);
      rot(B.hips, 0, 0.006 * sw2, 0.012 * sw);                                                         // slow weight shift on the board
      rot(B.lsh, 0, 0, 0.014 * br); rot(B.rsh, 0, 0, -0.014 * br);                                      // shoulders rise with the breath
      B.hair.forEach((h, i) => rot(h, -spd * 0.6 * (i + 1) * 0.35 + 0.018 * Math.sin(t * 1.2 + i), 0.02 * Math.sin(t * 0.9 + i * 1.7), 0));   // hair sways and trails when she glides
      if (B.rf) rot(B.rf, 0.07 * life.talk * Math.sin(t * 2.3), 0, 0.04 * life.talk * Math.sin(t * 1.7));      // a light conversational gesture
      // speech: a syllable generator (short vowels, small pauses between words)
      if (life.talk > 0.05) {
        life.sylT -= dt;
        if (life.sylT <= 0) { const pause = Math.random() < 0.16; life.syl = pause ? 0 : 0.3 + Math.random() * 0.5; life.sylT = pause ? 0.14 + Math.random() * 0.12 : 0.09 + Math.random() * 0.1; if (!pause && Math.random() < 0.12) { life.nod = 1; } if (Math.random() < 0.05) life.brow = 1; }
      } else life.syl = 0;
      life.mouth += (life.syl * life.talk - life.mouth) * Math.min(1, dt * 22);
      life.nod += (0 - life.nod) * Math.min(1, dt * 4); life.brow += (0 - life.brow) * Math.min(1, dt * 3);
      // blink: every 2.5-6 s, one in five is a double blink
      life.nextBlink -= dt;
      if (life.nextBlink <= 0 && life.blink < 0) { life.blink = 0; life.dbl = Math.random() < 0.2; life.nextBlink = 2.5 + Math.random() * 3.5; }
      let bl = 0;
      if (life.blink >= 0) { life.blink += dt; const k = life.blink / 0.17; bl = k < 0.4 ? k / 0.4 : Math.max(0, 1 - (k - 0.4) / 0.6); if (k >= 1) { if (life.dbl) { life.dbl = false; life.blink = 0; } else life.blink = -1; } }
      if (inf) {
        inf[MI.blink] = Math.max(inf[MI.blink], bl);
        if (MI.mouthOpen !== undefined) inf[MI.mouthOpen] = Math.max(inf[MI.mouthOpen] * 0.6, Math.min(0.62, life.mouth));
        if (MI.browUp !== undefined) inf[MI.browUp] = Math.max(inf[MI.browUp], 0.5 * life.brow * life.talk);
        if (MI.smile !== undefined) inf[MI.smile] = Math.max(inf[MI.smile], 0.22 + 0.1 * Math.sin(t * 0.4));          // a soft, living half-smile
      }
      return { nod: life.nod * 0.05 * life.talk, wx: 0.022 * Math.sin(t * 0.71 + life.seed) + 0.011 * Math.sin(t * 1.93), wy: 0.03 * Math.sin(t * 0.47 + 2 + life.seed) + 0.012 * Math.sin(t * 1.3) };
    };
    g.step = (dt, spd) => {
      let want = 'Idle';
      g.sp = (g.sp || 0) + (spd - (g.sp || 0)) * Math.min(1, dt * 7);            // smoothed ground speed (per-frame speed is noisy while scrolling)
      if (seq.phase === 'welcome') want = 'Welcome';          // she waves when she reaches you
      else if (seq.phase === 'tablet' || seq.phase === 'pop') want = 'TabletShow';
      else if (sayOn || (review.on && performance.now() < review.pauseUntil)) want = 'Talk';
      g.play(want);
      unlife(); mixer.update(dt); const lf = lifeLayer(dt, clock, g.sp || 0);
      const yawT = (tour.on && tour.yaw != null) ? tour.yaw : (M.side === 'back' ? Math.PI : 0); let d = yawT - g.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
      g.yaw += d * (1 - Math.exp(-dt * 4)); ride.rotation.y = g.yaw;
      ride.position.set(0, FLOORY, -M.z);
      // the board: wheels roll with the distance travelled along her facing, a red glow breathes under it, and she leans into the glide
      const dzw = -(M.z - g.lastZ); g.lastZ = M.z; const along = Math.abs(dzw) < 0.3 ? dzw * Math.cos(g.yaw) : 0;           // ignore the cut back to the entrance
      board.wheels.forEach((w) => { w.rotation.x += along / (board.wheelR * U); });
      board.glow.material.opacity = 0.26 + 0.1 * Math.sin(clock * 2.4) + Math.min(0.2, g.sp * 1.1);
      g.pitch += (clamp(g.sp * 0.3, 0, 0.075) - g.pitch) * Math.min(1, dt * 2.6);
      lean.rotation.x = g.pitch; lean.rotation.z = Math.sin(clock * 0.9) * 0.006 * (1 + g.sp * 6);                          // a faint balancing sway
      holder.position.y = DECK;
      // she looks at you: head and neck turn toward the camera (up to ~32 degrees) while she faces the front, and relax when she rides away
      if (g.headB && g.neckB) {
        ride.updateMatrixWorld(true); const lc = holder.worldToLocal(camera.position.clone()); const a = Math.atan2(lc.x, lc.z);
        const tgt = (M.side !== 'back' && Math.abs(a) < 1.9) ? clamp(a, -0.56, 0.56) : 0;
        g.look += (tgt - g.look) * Math.min(1, dt * 4);
        rot(g.headB, lf.nod + lf.wx, g.look * 0.62 + lf.wy, 0); rot(g.neckB, 0, g.look * 0.38, 0);
      }
    };
    return g;
  }

  /* ---------- PHOTO LAYLA: the photoreal brand ambassador (cut out of the studio's own photos) stands on the same red hoverboard.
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

  /* ---------- state ---------- */
  const SAY = [                                      // short hints in the bottom bar (Layla's spoken lines appear above her head)
    'Swipe up to ride with me, or swipe sideways to look all around.',
    'Tap a frame to look inside a project.',
    'Tap a frame to explore it.',
    'You reached the end. Start your free project with us!',
  ];
  const NAMES = ['Entrance', 'Second pair', 'Third pair', 'The end of the hall'];
  const idxOf = (z) => (z < 0.65 ? 0 : z < 1.8 ? 1 : z < 2.65 ? 2 : 3);

  let pos = -0.45, target = 0, fling = 0, auto = false, keyDir = 0;     // continuous walk along the hall
  let dragYaw = 0, gyroYaw = 0, gyroYawT = 0, gyroPitch = 0, gyroPitchT = 0, gyroOn = false;
  let parX = 0, parY = 0, tgtX = 0, tgtY = 0, speed = 0;
  let qAvg = 0.016, qN = 0, qTier = -1, qDegraded = false;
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
  }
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
    if (qTier < 0) { qTier = isPhone() ? 1 : 0; if (hall) { hall.mirror.every = qTier >= 1 ? 2 : 1; } }
    renderer.setPixelRatio(dprFor()); renderer.setSize(W_, H_, false);
    if (hall) { hall.mirror.scale = W_ < 700 ? 0.4 : 0.5; hall.mirror.size(renderer.domElement.width, renderer.domElement.height); }      // phones: a lighter floor mirror keeps the glide smooth
    const a = W_ / H_; camera.aspect = a; lobby.classList.toggle('portrait', a < 1.05);
    // ultra-wide render: fit the width on wide screens, the height on mid screens, and in portrait show ~26 degrees of the hall (cream above and below)
    // portrait: the hall band fills ~62% of the screen height (the centre aisle, end wall and Mayla), project chips replace the off-screen side frames
    const fv = a >= IMG_ASPECT ? 2 * Math.atan(Math.tan(HFOV / 2) / a) : a >= 1 ? VFOV : 2 * Math.atan(Math.tan(VFOV / 2) / 0.62);
    camera.userData.baseFov = fv * 180 / Math.PI * (hall ? 1.12 : 1);
    // real 3D hall on a phone / portrait screen: a ~44 degree horizontal view so the three nearest frame pairs (all six frames) are on screen at the start
    if (hall && a < 1.05) camera.userData.baseFov = clamp(2 * Math.atan(Math.tan(22 * Math.PI / 180) / a) * 180 / Math.PI, 52, 100);
    camera.updateProjectionMatrix(); wake();
  }
  window.addEventListener('resize', resize);
  const maxYaw = () => {
    if (hall) return Infinity;                                  // the real 3D hall can be looked at all the way round (360 degrees)
    const viewH = 2 * Math.atan(Math.tan(camera.userData.baseFov * Math.PI / 360) * camera.aspect);
    return Math.max(0, (HFOV - viewH) / 2) * 0.8;
  };

  /* ---------- hotspots: DOM anchors that follow the projected frames ---------- */
  const hotsEl = $('hots3d');
  const anchors = FRAMES.map((f) => {
    const p = bySlug[f.slug], a = document.createElement('a');
    a.className = 'hot'; a.href = base + 'projects/' + p.slug + '.html'; a.dataset.slug = p.slug;
    a.dataset.label = p.name + ' · ' + p.typeLabel; a.setAttribute('aria-label', p.name + ', ' + p.typeLabel);
    hotsEl.appendChild(a); return { el: a, px: f.px, pair: f.pair, frame: hall ? hall.frames.find((q) => q.slug === f.slug) : null };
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
  function projectFrame(f) {                       // screen rectangle of a real 3D frame (its four front corners)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const w of f.world()) {
      v3.copy(w).applyMatrix4(camera.matrixWorldInverse); if (v3.z > -0.12) return null;
      v3.applyMatrix4(camera.projectionMatrix); const sx = (v3.x + 1) / 2 * W_, sy = (1 - v3.y) / 2 * H_;
      x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
    }
    return [x0, y0, x1, y1];
  }
  function placeAnchors() {
    const pair = cur > -1 && cur < 3 ? cur : -2;
    anchors.forEach((a) => {
      const b = a.frame ? projectFrame(a.frame) : projectBox(a.px), el = a.el;
      if (a.frame) a.pair = a.frame.pair;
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
    say.textContent = SAY[i];
    try { history.replaceState(null, '', i ? '#stop=' + (i + 1) : location.pathname + location.search); } catch (e) {}
  }
  function markUsed() {
    if (used) return; used = true;      // the instruction stays on screen
    try { sessionStorage.setItem('rw-walked', '1'); } catch (e) {}
  }

  function setAuto(on) {
    auto = on && !reduce; play.setAttribute('aria-pressed', auto);
    play.textContent = auto ? '❚❚ Pause' : (target >= ZMAX - 0.01 ? '↺ Walk again' : '▶ Auto-walk');
    if (!auto) review.on = false;
    if (auto) { fling = 0; markUsed(); endIntro(); tourCancel(); wake(); }
  }
  const walkTo = (z) => { target = clamp(z, 0, ZMAX); wake(); };

  /* ---------- the opening: glass doors open, Layla walks in, welcomes you, shows her tablet and asks what you would like ---------- */
  const msay = $('msay'), pop = $('pop'), popReview = $('pop-review'), popLook = $('pop-look'), popQ = $('pop-q');
  const escH = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const nm = (slug) => `<span class="mname">${escH(bySlug[slug].name)}</span>`;
  const plain = (h) => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, 'and').replace(/&nbsp;/g, ' ');
  let sayUntil = 0, sayOn = false, popPos = 0;
  function sayNow(html, ms) {
    msay.innerHTML = html; msay.classList.add('on'); sayOn = true; sayUntil = ms ? performance.now() + ms : 0;
    if (window.WalkPlayer && window.WalkPlayer.speak) window.WalkPlayer.speak(plain(html));
    wake();
  }
  function sayHide() { sayOn = false; msay.classList.remove('on'); }
  let cine = 0;                                  // 0..1 slow cinematic push-in while Layla welcomes you
  const lead = () => ((hall && W_ < H_) ? 0.46 : 1.7);      // how far ahead of you she rides in free mode (phones: close to the screen)
  const small = () => W_ < H_ || innerWidth < 900;                  // a phone, or any portrait screen (also phones set to 'desktop site')
  const wz = () => (!small() ? 0.85 : 0.36);          // phones: she rides right up to the screen   // where Layla stands to welcome you: close and big (a little further back on phones so the pop-up fits below her)
  const seq = { phase: 'doors', t0: 0 };         // doors -> walkin -> welcome -> tablet -> pop -> free
  const review = { on: false, pauseUntil: 0 };
  function showPop(mode) {
    popQ.innerHTML = mode === 'end'
      ? 'That is our design vault! Would you like to <span class="hl">explore it again</span>, or <span class="hl2">create your own interior design</span> with us?'
      : 'Welcome! Would you like to <span class="hl">explore our design vault</span> of six signature interiors, or <span class="hl2">create your own interior design</span> with us?';
    popReview.textContent = mode === 'end' ? '↺ Explore the vault again' : '▶ Explore the design vault (6 designs)';
    const pBook = $('pop-book'), pBuild = $('pop-build');
    if (pBook) pBook.hidden = mode !== 'end';
    if (pBuild) pBuild.textContent = mode === 'end' ? 'Create your own interior design now' : 'Create your own interior design with us';
    pop.dataset.mode = mode; popPos = pos; pop.hidden = false; void pop.offsetWidth; pop.classList.add('on');
    sayHide(); intro.classList.add('off'); wake();
  }
  function hidePop() { pop.classList.remove('on'); setTimeout(() => { if (!pop.classList.contains('on')) pop.hidden = true; }, 350); }
  function endIntro() {                          // any movement by you ends the opening; Layla then simply walks along with you
    if (seq.phase === 'free') return;
    seq.phase = 'free'; hidePop(); sayHide(); intro.classList.add('off');
    const gd0 = $('glassdoor'); if (gd0) gd0.remove();
  }
  function seqStep(now, dt) {                    // doors open at once; Layla glides in from the end of the hall in ~1.7 s, raises her tablet and asks her question
    switch (seq.phase) {
      case 'doors':
        M.z = START_Z; M.lastZ = START_Z; faceSide('front');
        if (now >= seq.t0 && (glbState !== 'loading' || now > seq.t0 + 6000)) { seq.phase = 'walkin'; seq.t1 = now; seq.k = 0; }
        break;
      case 'walkin': {
        faceSide('front'); seq.k = Math.min(1, (seq.k || 0) + Math.min(dt, 0.05) / 2.4); const k = seq.k, s3 = k * k * (3 - 2 * k), e = 0.45 * k + 0.55 * s3;          // she visibly rolls in from the far end: gentle start, steady glide, soft landing (never a jump)
        M.z = START_Z + (wz() - START_Z) * e;
        if (k >= 1) { M.z = wz(); seq.phase = 'welcome'; seq.t0 = now; sayNow('Welcome to <span class="mname">The Red and White Design Studio</span>!', 1900); }      // she has reached the front gate: now she greets you
        break; }
      case 'welcome': if (now - seq.t0 > 1600) { seq.phase = 'tablet'; seq.t0 = now; } break;      // wave and greeting first, then the tablet opens
      case 'tablet': M.tablet = clamp((now - seq.t0) / 500, 0, 1); if (now - seq.t0 > 600) { seq.phase = 'pop'; showPop('start'); } break;
      case 'pop': M.tablet = 1; break;
    }
  }
  // what Layla says about the projects as you walk past them (names come from data.js)
  const TALK = [
    { at: 0.3, hold: 5400, done: false, html: () => `On the left, ${nm('menswear-store-trichy')} in Trichy. On the right, ${nm('villa-living-tv-unit')}.` },
    { at: 1.35, hold: 4800, done: false, html: () => `Next, the ${nm('food-court')}, and ${nm('walk-in-wardrobe')}.` },
    { at: 2.25, hold: 4800, done: false, html: () => `Then the ${nm('ice-cream-hub')}, and ${nm('olive-bedroom')}.` },
  ];
  let endTalked = false;
  function talkStep(now) {
    if (seq.phase !== 'free' || cutting || tour.on) return;
    for (const c of TALK) {
      if (pos >= c.at && !c.done) { c.done = true; sayNow(c.html(), c.hold); if (review.on) review.pauseUntil = now + c.hold; }
      else if (pos < c.at - 0.25) c.done = false;
    }
    if (pos >= ZMAX - 0.04 && !endTalked) {
      endTalked = true; sayNow('That is the showroom! Tap any frame to step inside a project.', 4200);
      if (review.on) { review.on = false; setAuto(false); }
      setTimeout(() => { if (pos >= ZMAX - 0.2 && seq.phase === 'free') showPop('end'); }, 4500);
    }
    if (pos < ZMAX - 0.6) endTalked = false;
    if (!pop.hidden && Math.abs(pos - popPos) > 0.2) hidePop();            // walking on closes the pop-up
  }
  // a soft dissolve instead of a hard jump when the walk returns to the entrance
  const cutEl = document.createElement('div'); cutEl.className = 'cutfade'; lobby.appendChild(cutEl);
  let cutting = false;
  function cutToStart(then) {
    if (cutting) return; cutting = true;
    cutEl.classList.add('on'); review.pauseUntil = performance.now() + 1500;
    setTimeout(() => { pos = 0; target = 0; M.z = lead(); M.lastZ = M.z; wake(); if (then) then(); setTimeout(() => { cutEl.classList.remove('on'); cutting = false; }, 120); }, 380);
  }
  /* ---------- the guided tour ("explore the design vault"): Layla stays where she is and turns to each frame, introducing the six designs two at a time
     (on your right ... and on your left ...). After a pair she rides on to the next pair. Any walking by you ends the tour. ---------- */
  const tour = { on: false, i: 0, z: null, yaw: null, steps: [] };
  const TOUR_Z = [0.45, 1.72, 3.3];                // where she stands for each pair (the pairs of frames sit at z 1.35 / 2.62 / 4.25)
  const speakMs = (h) => clamp(plain(h).length * 62, 3600, 7200);
  function buildTour() {
    const pick = (stop, side) => S.projects.find((p) => p.stop === stop && p.side === side);
    const lead3 = ['', 'Now, ', 'Finally, '];
    const st = [{ yaw: null, html: 'Wonderful! Let me introduce our six designs, two at a time.' }];
    for (let s = 1; s <= 3; s++) {
      const r = pick(s, 'R'), l = pick(s, 'L');
      if (s > 1) st.push({ move: s - 1 });
      if (r) st.push({ yaw: 1.1, html: `${lead3[s - 1]}${lead3[s - 1] ? 'on' : 'On'} your right, we have ${nm(r.slug)}.` });
      if (l) st.push({ yaw: -1.1, html: `And on your left, ${nm(l.slug)}${l.place === 'Trichy' ? ' in Trichy' : ''}.` });
    }
    st.push({ yaw: null, html: 'That is our design vault! Tap any frame to step inside a project.', last: true });
    st.forEach((x) => { if (x.html) x.ms = speakMs(x.html); });
    return st;
  }
  function tourStart() { TALK.forEach((c) => { c.done = true; }); tour.on = true; tour.i = 0; tour.steps = buildTour(); tour.z = TOUR_Z[0]; tour.yaw = null; target = clamp(tour.z - lead(), 0, 2.85); wake(); }
  function tourCancel() { if (!tour.on) return; TALK.forEach((c) => { c.done = pos >= c.at; }); tour.on = false; tour.yaw = null; tour.z = null; sayHide(); }
  function tourStep(now) {
    if (!tour.on) return;
    const st = tour.steps[tour.i];
    if (!st) { tour.on = false; tour.yaw = null; tour.z = null; showPop('end'); return; }
    if (!st.t0) {
      st.t0 = now;
      if (st.move != null) { tour.yaw = null; tour.z = TOUR_Z[st.move]; target = clamp(tour.z - lead(), 0, 2.85); sayHide(); wake(); }
      else { tour.yaw = st.yaw; sayNow(st.html, st.ms); }
    }
    if (st.move != null) { if (Math.abs(pos - target) < 0.03 && Math.abs(M.z - tour.z) < 0.06 && now - st.t0 > 700) tour.i++; }
    else if (now - st.t0 > st.ms + 350) tour.i++;
  }
  function startReview() {                       // "explore the design vault": the guided tour above
    const wasEnd = pop.dataset.mode === 'end'; hidePop(); endIntro();
    TALK.forEach((c) => { c.done = false; }); endTalked = false;
    if (wasEnd || pos > 0.05) { sayHide(); cutToStart(tourStart); } else tourStart();
  }
  popReview.addEventListener('click', startReview);
  const popBuildBtn = $('pop-build');
  if (popBuildBtn) popBuildBtn.addEventListener('click', () => { const m = pop.dataset.mode || 'start'; hidePop(); if (window.RWPlanner) window.RWPlanner.open({ onClose: () => showPop(m) }); else location.href = 'contact.html#book'; });
  // Layla's welcome film (the studio's own clip): a full-screen player that loads only when asked for
  const film = $('film'), filmv = $('filmv'), filmBtn = $('pop-film');
  if (film) document.body.appendChild(film);      // page level, above the header
  function openFilm() { if (!film) return; hidePop(); film.hidden = false; if (!filmv.getAttribute('poster')) filmv.setAttribute('poster', base + 'assets/img/layla-film-poster.jpg'); if (!filmv.src) filmv.src = base + 'assets/media/layla-welcome.mp4?v=1'; filmv.currentTime = 0; const p = filmv.play(); if (p && p.catch) p.catch(() => {}); }
  function closeFilm() { if (!film || film.hidden) return; filmv.pause(); film.hidden = true; showPop(pop.dataset.mode || 'start'); }
  if (filmBtn) filmBtn.addEventListener('click', openFilm);
  if ($('film-x')) $('film-x').addEventListener('click', closeFilm);
  if (filmv) filmv.addEventListener('ended', closeFilm);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') closeFilm(); });
  popLook.addEventListener('click', () => { hidePop(); endIntro(); sayNow('Of course. Walk any time and I will walk with you.', 2800); });

  /* ---------- the frame loop ---------- */
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), eu = new THREE.Euler(), zee = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3();

  function frame(now) {
    if (document.body.classList.contains('player-open')) { running = false; return; }
    const dt = clamp((now - last) / 1000 || 0.016, 0.001, 0.05); last = now; clock += dt;
    if (hall && seq.phase !== 'doors') {          // watch the real frame time and keep the experience smooth
      qAvg += (dt - qAvg) * 0.05; qN++;
      if (qN > 40 && qN % 20 === 0) {
        if (qAvg > 0.030 && qTier < 3) { qDegraded = true; applyTier(qTier + 1); }
        else if (!qDegraded && qAvg < 0.0175 && qN > 150 && qTier > 0) applyTier(qTier - 1);      // a fast phone earns the full-quality reflection
      }
    }
    let busy = false;

    tweens = tweens.filter((t) => {
      if (now < t.t0) { busy = true; return true; }
      const p = clamp((now - t.t0) / t.dur, 0, 1); t.set(t.from + (t.to - t.from) * ease(p)); if (p < 1) { busy = true; return true; } return false;
    });

    const nowMs = performance.now();
    if (keyDir) { target += keyDir * 0.6 * dt; auto && setAuto(false); markUsed(); endIntro(); tourCancel(); busy = true; }
    if (auto) { if (nowMs >= review.pauseUntil) target += 0.17 * dt; busy = true; if (target >= ZMAX) { target = ZMAX; setAuto(false); } }   // slow walk; pauses while Layla talks about a project
    if (Math.abs(fling) > 0.01) { target += fling * dt; fling *= Math.pow(0.05, dt); busy = true; } else fling = 0;
    if (Math.abs(yawFling) > 0.03 && !dragging) { dragYaw += yawFling * dt; yawFling *= Math.pow(0.02, dt); busy = true; } else if (!dragging) yawFling = 0;    // the turn keeps gliding after you let go
    if (hall && !dragging) { if (dragYaw > Math.PI) dragYaw -= Math.PI * 2; else if (dragYaw < -Math.PI) dragYaw += Math.PI * 2; }
    target = clamp(target, 0, ZMAX);

    const prev = pos, k = reduce ? 1 : 1 - Math.exp(-dt * 5.5);
    pos += (target - pos) * k; if (Math.abs(target - pos) < 0.0004) pos = target; else busy = true;
    speed += (clamp((pos - prev) / dt, -2, 2) - speed) * Math.min(1, dt * 8);

    // MAYLA: the opening (doors, walk-in, welcome, tablet, pop-up), then she walks ahead of the camera along the whole hall and turns to face you at the end
    const inSeq = seq.phase !== 'free'; if (inSeq !== lobby.classList.contains('seq')) lobby.classList.toggle('seq', inSeq);
    cine += ((inSeq && seq.phase !== 'doors' ? 1 : 0) - cine) * Math.min(1, dt * 0.9);
    if (inSeq) seqStep(nowMs, dt);
    else {
      const LEAD = lead();
      const zT = tour.on && tour.z != null ? tour.z : clamp(pos + LEAD, LEAD, 4.55);
      M.z += (zT - M.z) * (1 - Math.exp(-dt * 1.6));
      faceSide(tour.on ? (tour.yaw == null && tour.steps[tour.i] && tour.steps[tour.i].move != null ? 'back' : 'front') : (pos < 0.12 || pos > ZMAX - 0.12 || (gm && speed < -0.04) ? 'front' : 'back'));   // she faces the way she is riding: toward you when you scroll back; during the tour she faces you while she talks
      M.tablet += (0 - M.tablet) * Math.min(1, dt * 4);
    }
    tourStep(nowMs); talkStep(nowMs);
    if (sayOn && sayUntil && nowMs > sayUntil) sayHide();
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
    camera.fov = (camera.userData.baseFov || 20) * (1 - cine * 0.06) + (reduce ? 0 : clamp(Math.abs(speed), 0, 1.2) * 0.9);
    camera.position.set(parX * (gyroOn ? 0.14 : hall ? 0.085 : 0.05), parY * (hall ? 0.05 : 0.03) + sway, -pos);
    camera.rotation.set(-parY * 0.012 + clamp(-gyroPitch * 0.5, -0.12, 0.12) - (hall && W_ < H_ ? 0.13 : 0), yaw - parX * (gyroOn ? 0.02 : 0.018), sway * 1.5, 'YXZ');
    camera.updateProjectionMatrix(); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    mat.uniforms.uGlow.value = smooth(2.2, 3.0, pos) * 0.6;
    if (hall) { hall.update(clock, camera); hall.mirror.render(renderer, scene, camera); reflection.visible = false; }
    renderer.render(scene, camera); placeAnchors(); placeSay();
  }
  // Layla's speech bubble follows her head on screen
  function placeSay() {
    if (!sayOn) return;
    v3.set(0, FLOORY + MAYLA_H * 1.04, -M.z); v3.applyMatrix4(camera.matrixWorldInverse);
    if (v3.z > -0.1) { msay.style.visibility = 'hidden'; return; }
    v3.applyMatrix4(camera.projectionMatrix);
    const bw = msay.offsetWidth || 240, bh = msay.offsetHeight || 80, topBar = 84;
    const sx = clamp((v3.x + 1) / 2 * W_, bw / 2 + 10, W_ - bw / 2 - 10), sy = clamp((1 - v3.y) / 2 * H_ - 12, topBar + bh, H_ - 40);
    msay.style.visibility = 'visible'; msay.style.left = sx.toFixed(0) + 'px'; msay.style.top = sy.toFixed(0) + 'px';
  }

  /* ---------- input: continuous walking ---------- */
  const locked = () => document.body.classList.contains('player-open');
  const REACH = 2.1;                       // dragging one screen height walks this far
  let dragging = false, axis = '', sx = 0, sy = 0, sTarget = 0, sYaw = 0, vy = 0, ly = 0, lt = 0, yawV = 0, lyaw = 0, lyt = 0, yawFling = 0;
  lobby.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,input,.topbar,.guide,.walkbar,.endcta .btn')) return;
    dragging = true; axis = ''; sx = e.clientX; sy = e.clientY; sTarget = target; sYaw = dragYaw; moved = 0; fling = 0; vy = 0; ly = e.clientY; lt = performance.now(); yawFling = 0; yawV = 0; lyaw = dragYaw; lyt = lt;
    auto && setAuto(false);
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !dragging) { tgtX = (e.clientX / W_ - .5) * 2; tgtY = (e.clientY / H_ - .5) * 2; wake(); }
    if (!dragging || locked()) return;
    const dx = e.clientX - sx, dy = e.clientY - sy; moved = Math.max(moved, Math.abs(dx), Math.abs(dy));
    if (!axis && moved > 10) axis = Math.abs(dy) >= Math.abs(dx) * 0.8 ? 'y' : 'x';
    if (axis === 'y') {
      target = clamp(sTarget - dy / H_ * REACH, 0, ZMAX); endIntro(); tourCancel();
      const t = performance.now(); if (t - lt > 16) { vy = vy * .6 + ((e.clientY - ly) / (t - lt)) * .4; ly = e.clientY; lt = t; }
      markUsed(); wake();
    } else if (axis === 'x') {
      if (hall) {                                               // swipe sideways: turn on the spot, all the way round, with inertia
        dragYaw = sYaw + dx / Math.max(W_, 320) * 2.9; endIntro(); markUsed();
        const t = performance.now(); if (t - lyt > 16) { yawV = yawV * .55 + ((dragYaw - lyaw) / ((t - lyt) / 1000)) * .45; lyaw = dragYaw; lyt = t; }
      } else { const m = maxYaw(); dragYaw = clamp(sYaw + dx / W_ * (m * 2.2), -m, m); }
      wake();
    }
  });
  const release = () => {
    if (!dragging) return; dragging = false;
    if (axis === 'y' && performance.now() - lt < 90) fling = clamp(-vy * 1000 / H_ * REACH * 0.9, -2, 2);
    if (axis === 'x' && hall && performance.now() - lyt < 90) yawFling = clamp(yawV, -4.5, 4.5);
    wake();
  };
  window.addEventListener('pointerup', release); window.addEventListener('pointercancel', release);

  lobby.addEventListener('wheel', (e) => {
    if (locked()) return;
    const d = e.deltaY * (e.deltaMode === 1 ? 16 : 1); auto && setAuto(false); fling = 0; endIntro();
    target = clamp(target + d * 0.00115, 0, ZMAX); markUsed(); tourCancel(); wake();
  }, { passive: true });

  const KEYS = { ArrowUp: 1, w: 1, W: 1, ArrowDown: -1, s: -1, S: -1 };
  document.addEventListener('keydown', (e) => {
    if (locked() || e.metaKey || e.ctrlKey) return;
    const t = document.activeElement && document.activeElement.tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
    if (KEYS[e.key]) { keyDir = KEYS[e.key]; wake(); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'a' || e.key === 'd') { const m = maxYaw(); dragYaw = clamp(dragYaw + (e.key === 'ArrowLeft' || e.key === 'a' ? .07 : -.07), -m, m); wake(); e.preventDefault(); }
    else if (e.key === 'Home') { walkTo(0); e.preventDefault(); } else if (e.key === 'End') { walkTo(ZMAX); e.preventDefault(); }
    else if (e.key === ' ' && t !== 'BUTTON' && t !== 'A') { e.preventDefault(); }          // auto-walk was removed: you walk and look yourself
  });
  document.addEventListener('keyup', (e) => { if (KEYS[e.key]) { keyDir = 0; } });

  range.addEventListener('input', () => { scrubbing = true; auto && setAuto(false); fling = 0; endIntro(); tourCancel(); walkTo(range.value / 1000 * ZMAX); markUsed(); });
  const endScrub = () => { scrubbing = false; };
  range.addEventListener('change', endScrub); range.addEventListener('pointerup', endScrub); range.addEventListener('blur', endScrub);
  // Auto-walk / Walk again = the slow review walk: Layla leads, talks about each project, and the camera pauses while she speaks
  play.addEventListener('click', () => {
    if (auto) { review.on = false; setAuto(false); return; }
    if (target >= ZMAX - 0.01 || pos >= ZMAX - 0.05) { cutToStart(); TALK.forEach((c) => { c.done = false; }); endTalked = false; }
    endIntro(); review.on = true; review.pauseUntil = performance.now() + 600; setAuto(true);
  });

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

  if (vbtn && window.WalkPlayer) vbtn.addEventListener('click', () => { const on = !window.WalkPlayer.isVoice(); window.WalkPlayer.setVoice(on); vbtn.setAttribute('aria-pressed', on); if (on) window.WalkPlayer.speak(sayOn ? plain(msay.innerHTML) : SAY[Math.max(0, cur)]); });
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

  /* ---------- start: Layla walks in ---------- */
  function playWalk() {                          // replay the welcome: she walks in again from the end of the shop
    seq.phase = 'walkin'; seq.t1 = performance.now(); seq.k = 0; M.z = START_Z; M.lastZ = START_Z; M.pivot = 1; M.side = 'front'; M.fromSide = 'front'; M.w = 0; M.tablet = 0;
    hidePop(); sayHide(); tourCancel(); review.on = false; endTalked = false; TALK.forEach((c) => { c.done = false; });
    const el = intro; el.classList.remove('off'); el.style.opacity = ''; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
    wake();
  }
  // once the tagline has faded in, hand its opacity to CSS so it can fade out again as we walk away
  intro.addEventListener('animationend', () => { intro.style.animation = 'none'; intro.style.opacity = '1'; });
  $('replay').addEventListener('click', () => { auto && setAuto(false); fling = 0; walkTo(0); playWalk(); });

  resize();
  const m0 = /stop=(\d)/.exec(location.hash);
  const start0 = m0 ? [0, 0, 1.3, 2.3, ZMAX][clamp(+m0[1], 1, 4)] : 0;    // #stop=1..4 comes from "Back to the lobby" in a walkthrough
  pos = start0 ? start0 : -0.45; target = start0; cur = -1; hud(idxOf(start0));
  if (start0) { seq.phase = 'free'; M.z = clamp(start0 + lead(), lead(), 4.55); M.side = M.fromSide = start0 > ZMAX - 0.12 ? 'front' : 'back'; M.pivot = 1; }
  M.lastZ = M.z; setSide(M.side); setSide._cur = M.side; placeMayla(0.016, 0); render();
  // the hall is on screen: lift the loader now. Layla's 3D model streams in behind it (preloaded by the page head); if it fails, the photo guide steps in.
  const needPlate = () => document.querySelectorAll('img[data-src]').forEach((i) => { i.src = i.dataset.src; });
  if (!hall || wantPlate) needPlate();
  if (/[?&]puppet=1/.test(location.search) || wantPlate) { glbState = 'failed'; loadPuppet(); }
  else (/[?&]model=photo/.test(location.search) ? loadPhotoLayla().catch((e) => { console.warn('photo Layla unavailable, trying the 3D model', e); return loadGlbMayla(); }) : loadGlbMayla()).then(async (g) => { try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); } catch (e) {} gm = g; glbState = 'ready'; wake(); }).catch((e) => { console.warn('3D Layla unavailable, using the photo guide', e); glbState = 'failed'; loadPuppet(); wake(); });
  const ld = $('loader'); ld.classList.add('done'); setTimeout(() => ld.remove(), 450);
  // the shop's glass doors slide open straight away
  const gd = $('glassdoor');
  if (start0 || reduce) {
    if (gd) gd.remove();
    if (!start0) { seq.phase = 'pop'; M.z = wz(); M.lastZ = wz(); M.tablet = 1; showPop('start'); }
  } else {
    seq.phase = 'doors'; seq.t0 = performance.now() + 200;
    setTimeout(() => { if (gd) gd.classList.add('open'); }, 40);
    setTimeout(() => { if (gd && gd.parentNode) gd.remove(); }, 1300);
  }
  wake();
  window.RWLobby = { get gm() { return gm; }, get renderer() { return renderer; }, get scene() { return scene; }, get tier() { return qTier; }, walkTo, getPos: () => pos, setGyro, getLook: () => ({ yaw: dragYaw + gyroYaw, parX }), mayla: M, seq, review, showPop, sayNow, startReview, endIntro };   // handy for debugging
}
