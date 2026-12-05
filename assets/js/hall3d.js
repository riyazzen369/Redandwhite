/* The showroom as REAL 3D geometry (not a flat picture):
   marble floor with a live planar reflection, panelled wall, window wall with the city outside, velvet end wall with the gold-framed art,
   a crimson velvet ceiling with glowing laser lines and cove lights, six deep velvet portal frames that really stand in the hall
   (thick slabs, recessed pictures, glowing inner edges, floor labels, contact shadows), window light shafts and floating dust.
   Units: the hall is 1.0 wide (x -0.5..0.5), 6 long (z 0 to -6), floor at FLOORY, ceiling at CEILY (1 unit is about 10 m). */
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
export async function buildHall(T, o) {
  const { FLOORY: FY, ZEND: ZE, base, aniso, projects } = o;
  const HW = 0.5, CY = ZE * 194 / (12 * 258), Z0 = 0.9, LEN = Z0 + ZE, WH = CY - FY;
  const group = new T.Group(); group.name = 'hall';
  const SRGB = T.SRGBColorSpace;
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();

  /* ---------- procedural textures ---------- */
  const canvasTex = (w, h, draw, rep) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = SRGB; t.anisotropy = aniso; if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep[0], rep[1]); } return t;
  };
  const velvet = (hue, w, h, folds) => canvasTex(w, h, (g, W, H) => {
    g.fillStyle = hue; g.fillRect(0, 0, W, H);
    for (let i = 0; i < folds; i++) {                                   // vertical drapes: soft light and dark bands
      const x = rnd() * W, bw = 10 + rnd() * 46, a = 0.05 + rnd() * 0.16, dark = rnd() < 0.5;
      const gr = g.createLinearGradient(x, 0, x + bw, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, dark ? `rgba(20,0,4,${a})` : `rgba(255,120,130,${a * 0.7})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x, 0, bw, H);
    }
    const d = g.getImageData(0, 0, W, H), px = d.data;                   // pile noise
    for (let i = 0; i < px.length; i += 4) { const n = (rnd() - 0.5) * 22; px[i] += n; px[i + 1] += n * 0.4; px[i + 2] += n * 0.5; }
    g.putImageData(d, 0, 0);
  });
  const marbleTex = canvasTex(1024, 1024, (g, W, H) => {
    // warm taupe-greige polished marble, as in the render: soft clouds of lighter and darker stone, fine brown veining
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#cbbdb0'); bg.addColorStop(0.35, '#c2b3a6'); bg.addColorStop(0.7, '#d0c3b6'); bg.addColorStop(1, '#c6b8ab'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 46; i++) {
      const x = rnd() * W, y = rnd() * H, r = 80 + rnd() * 280, lite = rnd() < 0.5, gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = lite ? '240,230,218' : '140,116,100'; gr.addColorStop(0, `rgba(${c},${lite ? 0.12 + rnd() * 0.12 : 0.08 + rnd() * 0.10})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 110; i++) {                                      // veins: mostly dark taupe, some pale
      let x = rnd() * W, y = rnd() * H, a = rnd() * 6.28; g.beginPath(); g.moveTo(x, y);
      const n = 6 + (rnd() * 12 | 0); for (let k = 0; k < n; k++) { a += (rnd() - 0.5) * 1.0; x += Math.cos(a) * (26 + rnd() * 70); y += Math.sin(a) * (26 + rnd() * 70); g.lineTo(x, y); }
      const pale = rnd() < 0.3;
      g.strokeStyle = pale ? `rgba(246,240,230,${0.10 + rnd() * 0.22})` : `rgba(${105 + (rnd() * 30 | 0)},${88 + (rnd() * 24 | 0)},${78 + (rnd() * 24 | 0)},${0.06 + rnd() * 0.20})`; g.lineWidth = 0.5 + rnd() * 2.6; g.stroke();
    }
  }, [2, 14]);
  const panelTex = canvasTex(512, 512, (g, W, H) => {
    // smooth warm-greige stone/plaster wall in large panels (as in the render), cooler and darker toward the ceiling
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#bdb0a2'); bg.addColorStop(0.22, '#d3c8bb'); bg.addColorStop(0.65, '#ddd3c6'); bg.addColorStop(1, '#cfc3b5'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 30; i++) {
      const x = rnd() * W, y = rnd() * H, r = 60 + rnd() * 190, lite = rnd() < 0.5, gr = g.createRadialGradient(x, y, 0, x, y, r);
      const c = lite ? '246,240,230' : '150,128,110'; gr.addColorStop(0, `rgba(${c},${lite ? 0.14 : 0.10})`); gr.addColorStop(1, `rgba(${c},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    g.fillStyle = 'rgba(95,76,62,0.36)'; g.fillRect(0, 0, 3, H); g.fillStyle = 'rgba(255,250,240,0.4)'; g.fillRect(3, 0, 2, H);   // panel joint
    g.fillStyle = 'rgba(80,60,48,0.22)'; g.fillRect(0, 0, W, 16);                                                                       // shadow under the cove
    g.fillStyle = 'rgba(96,78,64,0.30)'; g.fillRect(0, H - 40, W, 40); g.fillStyle = 'rgba(255,250,240,0.3)'; g.fillRect(0, H - 42, W, 2); // skirting
  }, [LEN / 0.9, 1]);
  const skyTex = canvasTex(1536, 512, (g, W, H) => {
    // the view through the glass wall: blue sky, a bright coastal sea, a hazy city across the bay and rust-coloured cliffs
    const hz = H * 0.5;
    const sk = g.createLinearGradient(0, 0, 0, hz); sk.addColorStop(0, '#6fa9d8'); sk.addColorStop(0.55, '#a9d1ea'); sk.addColorStop(1, '#eaf3f3'); g.fillStyle = sk; g.fillRect(0, 0, W, hz);
    const sun = g.createRadialGradient(W * 0.68, hz * 0.85, 0, W * 0.68, hz * 0.85, 360); sun.addColorStop(0, 'rgba(255,248,226,0.7)'); sun.addColorStop(1, 'rgba(255,248,226,0)'); g.fillStyle = sun; g.fillRect(0, 0, W, hz + 40);
    for (let i = 0; i < 16; i++) { const x = rnd() * W, y = 20 + rnd() * hz * 0.6, w = 90 + rnd() * 200; g.fillStyle = `rgba(255,255,255,${0.16 + rnd() * 0.2})`; g.beginPath(); g.ellipse(x, y, w, 10 + rnd() * 16, 0, 0, 6.3); g.fill(); }
    const sea = g.createLinearGradient(0, hz, 0, H); sea.addColorStop(0, '#9ccbe0'); sea.addColorStop(0.35, '#5d9bbd'); sea.addColorStop(1, '#2f6a93'); g.fillStyle = sea; g.fillRect(0, hz, W, H - hz);
    for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(255,255,255,${0.12 + rnd() * 0.35})`; g.fillRect(rnd() * W, hz + 4 + Math.pow(rnd(), 1.6) * (H - hz - 6), 14 + rnd() * 70, 1 + (rnd() * 2 | 0)); }
    for (let i = 0; i < 70; i++) {                                                  // the city across the bay
      const x = W * 0.30 + rnd() * W * 0.34, w = 8 + rnd() * 22, h = 16 + rnd() * 80 * (1 - Math.abs(x / W - 0.47) * 1.8);
      g.fillStyle = `rgba(${150 + (rnd() * 26 | 0)},${166 + (rnd() * 24 | 0)},${186 + (rnd() * 22 | 0)},0.82)`; g.fillRect(x, hz - h, w, h + 3);
      g.fillStyle = 'rgba(255,255,255,0.22)'; for (let y = hz - h + 4; y < hz - 3; y += 6) g.fillRect(x + 2, y, Math.max(2, w - 5), 1);
    }
    const cliff = (x0, x1, top, flip) => {                                         // rust cliffs with strata and green scrub
      const pts = []; for (let i = 0; i <= 18; i++) { const t = i / 18, e = flip ? 1 - t : t; pts.push([x0 + (x1 - x0) * t, hz - top * (0.35 + 0.65 * Math.pow(1 - Math.abs(2 * e - 1) * 0.0 - e, 0.7) * (0.7 + 0.5 * rnd()))]); }
      const gr = g.createLinearGradient(0, hz - top, 0, hz + 30); gr.addColorStop(0, '#b99a72'); gr.addColorStop(0.5, '#93745a'); gr.addColorStop(1, '#6c5a46'); g.fillStyle = gr;
      g.beginPath(); g.moveTo(x0, hz + 24); pts.forEach((p) => g.lineTo(p[0], p[1])); g.lineTo(x1, hz + 24); g.closePath(); g.fill();
      for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(${70 + (rnd() * 50 | 0)},${52 + (rnd() * 30 | 0)},${40 + (rnd() * 20 | 0)},${0.12 + rnd() * 0.25})`; g.lineWidth = 1 + rnd() * 2; const x = x0 + rnd() * (x1 - x0), y = hz - top * rnd(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + rnd() * 50, y + 4 + rnd() * 6); g.stroke(); }
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${96 + (rnd() * 30 | 0)},${112 + (rnd() * 26 | 0)},${66 + (rnd() * 20 | 0)},0.55)`; g.beginPath(); g.ellipse(x0 + rnd() * (x1 - x0), hz - top * (0.15 + rnd() * 0.6), 8 + rnd() * 18, 4 + rnd() * 8, 0, 0, 6.3); g.fill(); }
    };
    cliff(-20, W * 0.24, 150, false); cliff(W * 0.86, W + 20, 120, true);
    for (let i = 0; i < 8; i++) { const x = W * (0.12 + rnd() * 0.7), y = hz + 14 + rnd() * (H - hz) * 0.5; g.fillStyle = 'rgba(255,255,255,0.9)'; g.fillRect(x, y, 14 + rnd() * 12, 3); g.fillRect(x + 4, y - 3, 6, 3); }
  }, [LEN / 1.9, 1]);
  const glowTex = canvasTex(128, 128, (g, W) => { const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, W); });
  const stripTex = canvasTex(64, 16, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.5, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
  const beamTex = canvasTex(8, 128, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, 'rgba(255,240,205,0.55)'); gr.addColorStop(1, 'rgba(255,240,205,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
  const shadowTex = canvasTex(128, 128, (g, W) => { const gr = g.createRadialGradient(W / 2, W / 2, 0, W / 2, W / 2, W / 2); gr.addColorStop(0, 'rgba(30,5,10,0.55)'); gr.addColorStop(1, 'rgba(30,5,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, W); });

  const add = (m) => { group.add(m); return m; };
  const quad = (w, h, mat) => new T.Mesh(new T.PlaneGeometry(w, h), mat);
  const basic = (o2) => new T.MeshBasicMaterial(Object.assign({ side: T.DoubleSide }, o2));
  const addBlend = (o2) => basic(Object.assign({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false }, o2));

  /* ---------- floor (live planar reflection) ---------- */
  const floorMat = new T.ShaderMaterial({
    uniforms: { uMarble: { value: marbleTex }, uMirror: { value: null }, uTexMat: { value: new T.Matrix4() }, uMix: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec4 vM; varying vec3 vW; uniform mat4 uTexMat; void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; vM = uTexMat*w; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `
      uniform sampler2D uMarble, uMirror; uniform float uMix; varying vec2 vUv; varying vec4 vM; varying vec3 vW;
      void main(){
        vec3 m = texture2D(uMarble, vUv * vec2(2.0, 14.0)).rgb;
        vec3 vd = normalize(cameraPosition - vW); float fres = pow(1.0 - clamp(vd.y, 0.0, 1.0), 2.2);
        vec2 q = vM.xy / vM.w; vec3 r = vec3(0.0);
        float bl = 0.0035 + fres * 0.004;
        r += texture2D(uMirror, q).rgb * 0.34;
        r += texture2D(uMirror, q + vec2(bl, 0.0)).rgb * 0.165; r += texture2D(uMirror, q - vec2(bl, 0.0)).rgb * 0.165;
        r += texture2D(uMirror, q + vec2(0.0, bl)).rgb * 0.165; r += texture2D(uMirror, q - vec2(0.0, bl)).rgb * 0.165;
        float k = (0.12 + 0.24 * fres) * uMix;                  // polished stone: a clear but bright mirror (too strong and the dark ceiling turns the floor black)
        vec3 c = mix(m * 1.04, r, k);
        c += vec3(0.05, 0.03, 0.02) * smoothstep(-1.0, -5.0, vW.z) * 0.0;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(HW * 2, LEN), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, (Z0 - ZE) / 2); add(floor);
  [-0.19, 0.19].forEach((x) => {                                      // the darker bronze inlay bands that run the length of the aisle, with a fine pale edge
    const band = quad(0.017, LEN, basic({ color: 0x8c796a, transparent: true, opacity: 0.62, fog: true })); band.rotation.x = -Math.PI / 2; band.position.set(x, FY + 0.0004, (Z0 - ZE) / 2); add(band);
    [-1, 1].forEach((s) => { const e = quad(0.0018, LEN, basic({ color: 0xe9dcc4, transparent: true, opacity: 0.75, fog: true })); e.rotation.x = -Math.PI / 2; e.position.set(x + s * 0.0098, FY + 0.0006, (Z0 - ZE) / 2); add(e); });
  });

  /* ---------- walls ---------- */
  const left = quad(LEN, WH, basic({ map: panelTex, fog: true })); left.rotation.y = Math.PI / 2; left.position.set(-HW, FY + WH / 2, (Z0 - ZE) / 2); add(left);
  const outside = quad(LEN, WH * 1.05, basic({ map: skyTex, fog: false })); outside.rotation.y = -Math.PI / 2; outside.position.set(HW + 0.12, FY + WH / 2, (Z0 - ZE) / 2); add(outside);
  const steel = basic({ color: 0x38312e, fog: true });
  for (let z = Z0 - 0.2; z > -ZE; z -= 0.55) { const b = new T.Mesh(new T.BoxGeometry(0.008, WH, 0.008), steel); b.position.set(HW - 0.004, FY + WH / 2, z); add(b); }
  [FY + 0.004, CY - 0.004, FY + WH * 0.62].forEach((y, i) => { const b = new T.Mesh(new T.BoxGeometry(0.008, i === 2 ? 0.004 : 0.008, LEN), steel); b.position.set(HW - 0.004, y, (Z0 - ZE) / 2); add(b); });
  const glass = quad(LEN, WH, addBlend({ map: stripTex, color: 0xffffff, opacity: 0.1 })); glass.rotation.y = -Math.PI / 2; glass.position.set(HW - 0.002, FY + WH / 2, (Z0 - ZE) / 2); add(glass);

  /* ---------- ceiling: velvet, laser lines, cove lights, downlights ---------- */
  const cTex = velvet('#5c0d18', 512, 512, 40); cTex.repeat.set(2, LEN / 0.5); cTex.wrapS = cTex.wrapT = T.RepeatWrapping;
  const ceil = quad(HW * 2, LEN, basic({ map: cTex, fog: true })); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, CY, (Z0 - ZE) / 2); add(ceil);
  const laserCore = addBlend({ color: 0xff3a4c, opacity: 0.9 }), laserGlow = addBlend({ map: stripTex, color: 0xff2638, opacity: 0.24 });
  const strip = (x1, z1, x2, z2, w, mat) => {            // a flat strip on the ceiling from (x1,z1) to (x2,z2), facing down
    const len = Math.hypot(x2 - x1, z2 - z1), pivot = new T.Object3D(), m = quad(len, w, mat); m.rotation.x = Math.PI / 2; pivot.add(m);
    pivot.position.set((x1 + x2) / 2, CY - 0.0015, (z1 + z2) / 2); pivot.rotation.y = -Math.atan2(z2 - z1, x2 - x1); return pivot;
  };
    const line = (x1, z1, x2, z2) => {                                     // a laser line on the ceiling with a soft glow around it
    const a = strip(x1, z1, x2, z2, 0.0035, laserCore), b = strip(x1, z1, x2, z2, 0.03, laserGlow); a.children[0].renderOrder = 3; b.children[0].renderOrder = 2; add(a); add(b);
  };
  const XO = 0.45, XI = 0.25;
  for (let k = 0; k < 7; k++) {                                          // the geometric coffer pattern of the render
    const za = 0.6 - k * 1.0, zb = za - 1.0;
    line(-XO, za, -XO, zb); line(XO, za, XO, zb); line(-XI, za, -XI, zb); line(XI, za, XI, zb);
    line(-XO, za, -XI, zb); line(XO, za, XI, zb);
    if (k % 2 === 0) { line(-XI, za, XI, zb); } else { line(XI, za, -XI, zb); }
    line(-XO, za, XO, za);
  }
  [-1, 1].forEach((s) => { const c = quad(0.03, LEN, addBlend({ map: stripTex, color: 0xffe2b8, opacity: 0.8 })); c.rotation.x = Math.PI / 2; c.rotation.y = 0; c.position.set(s * (HW - 0.018), CY - 0.002, (Z0 - ZE) / 2); c.renderOrder = 2; add(c); });
  for (let z = 0.3; z > -ZE; z -= 0.75) [-0.34, 0.34].forEach((x) => {
    const d = quad(0.026, 0.026, addBlend({ map: glowTex, color: 0xfff0d2, opacity: 0.95 })); d.rotation.x = Math.PI / 2; d.position.set(x, CY - 0.002, z); d.renderOrder = 3; add(d);
  });

  /* ---------- end wall: velvet drapes + the gold-framed art, lit by a spot ---------- */
  const eTex = velvet('#5e0e1b', 512, 256, 70); eTex.wrapS = T.RepeatWrapping; eTex.repeat.set(2, 1);
  const endWall = quad(HW * 2, WH, basic({ map: eTex, fog: true })); endWall.position.set(0, FY + WH / 2, -ZE); add(endWall);
  // the gold-framed art loads in the background (the hall appears at once, the picture fades in when it arrives)
  const artMat = basic({ color: 0x5e0e1b, fog: true }); const art = quad(0.43, 0.352, artMat); art.position.set(0, 0.137, -ZE + 0.004); add(art);
  new T.TextureLoader().load(base + 'assets/img/hall-art.jpg?v=1', (t) => { t.colorSpace = SRGB; t.anisotropy = aniso; artMat.map = t; artMat.color.set(0xffffff); artMat.needsUpdate = true; });
  const spot = quad(0.9, 0.7, addBlend({ map: glowTex, color: 0xffd9a8, opacity: 0.35 })); spot.position.set(0, 0.12, -ZE + 0.02); add(spot);
  const baseGlow = quad(HW * 2, 0.03, addBlend({ map: stripTex, color: 0xffe2b8, opacity: 0.8 })); baseGlow.position.set(0, FY + 0.012, -ZE + 0.003); add(baseGlow);

  /* ---------- the entrance wall behind the visitor (seen when you turn all the way round): wine velvet, a glass double door, the studio sign ---------- */
  {
    const ent = new T.Group(); ent.rotation.y = Math.PI; ent.position.set(0, 0, Z0 - 0.002); group.add(ent);       // local +z points back into the hall, toward the viewer
    const put = (m, x, y, z) => { m.position.set(x, y, z); ent.add(m); return m; };
    put(quad(HW * 2, WH, basic({ map: eTex, fog: true })), 0, FY + WH / 2, 0);
    const bronze = basic({ color: 0x3a2a1f, fog: true }), dw = 0.30, dh = 0.34;
    put(quad(dw + 0.016, dh + 0.01, bronze), 0, FY + dh / 2, 0.001);
    const doorT = canvasTex(256, 256, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#fbf6ec'); gr.addColorStop(0.6, '#e8f0f2'); gr.addColorStop(1, '#cfe0e8'); g.fillStyle = gr; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(W * 0.12, 0, W * 0.05, H); g.fillRect(W * 0.62, 0, W * 0.03, H); });
    put(quad(dw, dh, basic({ map: doorT, fog: false })), 0, FY + dh / 2, 0.002);
    put(quad(0.003, dh, bronze), 0, FY + dh / 2, 0.003);
    [-1, 1].forEach((s) => put(quad(0.004, 0.07, basic({ color: 0xd2cabd, fog: true })), s * 0.016, FY + 0.17, 0.004));
    const signT = canvasTex(1024, 192, (g, W, H) => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#f1d386'; if ('letterSpacing' in g) g.letterSpacing = '16px';
      g.font = '400 70px Jost, Inter, Arial, sans-serif'; g.fillText('THE RED AND WHITE', W / 2, H * 0.40);
      g.fillStyle = '#e7c46f'; g.font = '400 36px Jost, Inter, Arial, sans-serif'; if ('letterSpacing' in g) g.letterSpacing = '24px'; g.fillText('DESIGN STUDIO', W / 2, H * 0.78);
    });
    put(quad(0.5, 0.094, basic({ map: signT, transparent: true, fog: true })), 0, FY + dh + 0.075, 0.004);
    put(quad(0.6, 0.42, addBlend({ map: glowTex, color: 0xffd9a8, opacity: 0.34 })), 0, FY + dh * 0.62, 0.006);
    [-0.34, 0.34].forEach((x) => put(quad(0.26, 0.4, addBlend({ map: glowTex, color: 0xffc98a, opacity: 0.3 })), x, FY + 0.22, 0.006));
    put(quad(HW * 2, 0.03, addBlend({ map: stripTex, color: 0xffe2b8, opacity: 0.7 })), 0, FY + 0.012, 0.004);
  }

  /* ---------- wall sconces (warm light pools on the panelled wall) ---------- */
  [-0.9, -2.3, -3.7, -5.1].forEach((z) => {
    const sc = new T.Mesh(new T.BoxGeometry(0.008, 0.05, 0.016), basic({ color: 0xfff1d8, fog: false })); sc.position.set(-HW + 0.006, 0.13, z); add(sc);
    const pool = quad(0.34, 0.5, addBlend({ map: glowTex, color: 0xffc98a, opacity: 0.4 })); pool.rotation.y = Math.PI / 2; pool.position.set(-HW + 0.004, 0.10, z); add(pool);
  });

  /* ---------- window light shafts ---------- */
  const beamMat = addBlend({ map: beamTex, opacity: 0.13, side: T.DoubleSide });
  [-0.7, -1.9, -3.1, -4.3].forEach((z) => {
    const g = new T.BufferGeometry(), a = [HW, CY, z, HW, CY, z - 0.5, -0.12, FY, z - 0.5 + 0.7, -0.12, FY, z + 0.7];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(a), 3)); g.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const m = new T.Mesh(g, beamMat); m.renderOrder = 4; add(m);
  });

  /* ---------- the six portal frames ---------- */
  const OW = 0.215, OH = 0.27, BD = 0.034, DP = 0.036;                       // outer width/height, border, depth
  const PAIRZ = [1.35, 2.62, 4.25], FACE = 0.6, XC = 0.352;
  const velvetFrame = velvet('#5f0c1a', 256, 256, 18);                          // deep wine velvet, as in the render
  const frameMat = new T.MeshPhysicalMaterial({ map: velvetFrame, color: 0xffffff, roughness: 0.9, metalness: 0, sheen: 1, sheenColor: new T.Color(0xff4f63), sheenRoughness: 0.5, envMapIntensity: 0.3 });
  const innerMat = new T.MeshStandardMaterial({ color: 0x4a0a14, roughness: 1 });
  const tl = new T.TextureLoader();
  const loadTex = (u) => new Promise((res) => tl.load(base + u, (t) => { t.colorSpace = SRGB; t.anisotropy = aniso; res(t); }, undefined, () => res(null)));
  const picMats = [];                                       // project pictures load in the background into the frames (small 720px versions first)
  const frames = [], IW = OW - 2 * BD, IH = OH - 2 * BD;
  const labelTex = (txt) => canvasTex(1024, 192, (g, W, H) => {
    g.font = '700 92px Jost, Inter, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = 92; while (g.measureText(txt).width > W - 60 && fs > 40) { fs -= 4; g.font = `700 ${fs}px Jost, Inter, Arial, sans-serif`; }
    g.shadowColor = 'rgba(255,255,255,0.95)'; g.shadowBlur = 14; g.fillStyle = '#8e1b24'; g.fillText(txt, W / 2, H / 2 + 4); g.fillText(txt, W / 2, H / 2 + 4);
  });
  projects.forEach((p, i) => {
    const pair = Math.max(0, Math.min(2, (p.stop || 1) - 1)), side = p.side === 'R' ? 1 : -1, z0 = PAIRZ[pair];
    const g = new T.Group(); g.position.set(side * XC, FY, -z0); g.rotation.y = -side * FACE; group.add(g);
    const box = (w, h, d, x, y, z, m) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m || frameMat); b.position.set(x, y, z); g.add(b); return b; };
    box(OW, BD, DP, 0, OH - BD / 2, 0); box(OW, BD, DP, 0, BD / 2, 0); box(BD, IH, DP, -(OW / 2 - BD / 2), OH / 2, 0); box(BD, IH, DP, OW / 2 - BD / 2, OH / 2, 0);
    box(IW + 0.002, IH + 0.002, 0.004, 0, OH / 2, -DP / 2 + 0.003, innerMat);                              // back of the recess
    const pic = quad(IW, IH, basic({ color: 0x8a1c28, toneMapped: false, fog: false })); picMats[i] = pic.material;
    pic.position.set(0, OH / 2, -DP / 2 + 0.006); g.add(pic);
    const sheen = quad(IW, IH, addBlend({ map: stripTex, color: 0xffffff, opacity: 0.08 })); sheen.position.set(0, OH / 2, DP / 2 - 0.004); sheen.rotation.z = 0.5; g.add(sheen);
    const lz = DP / 2 + 0.0008, lw = 0.0042, glow = addBlend({ map: glowTex, color: 0xff2e42, opacity: 0.46 }), core = addBlend({ color: 0xff6a78, opacity: 0.98 });
    [[0, OH - BD, IW + 0.004, lw], [0, BD, IW + 0.004, lw], [-IW / 2, OH / 2, lw, IH], [IW / 2, OH / 2, lw, IH]].forEach(([x, y, w, h]) => {
      const c = quad(w, h, core); c.position.set(x, y, lz); g.add(c);
      const gl = quad(w > lw ? w + 0.02 : 0.026, h > lw ? h + 0.02 : 0.026, glow); gl.position.set(x, y, lz - 0.0004); g.add(gl);
    });
    const sh = quad(OW * 2.4, OW * 1.4, basic({ map: shadowTex, transparent: true, depthWrite: false, fog: false })); sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.0007, 0.02); sh.rotation.z = 0; g.add(sh);
    const lab = quad(0.34, 0.34 * 192 / 1024, basic({ map: labelTex(p.floorName || p.name), transparent: true, depthWrite: false, fog: true }));
    lab.rotation.x = -Math.PI / 2; const nz = Math.cos(FACE), nx = -Math.sin(FACE) * side; lab.position.set(side * XC + nx * 0.22 - side * 0.0, FY + 0.0012, -z0 + nz * 0.22); group.add(lab);
    frames.push({ slug: p.slug, pair, group: g, local: [[-OW / 2, 0, DP / 2], [OW / 2, 0, DP / 2], [OW / 2, OH, DP / 2], [-OW / 2, OH, DP / 2]], lasers: [glow, core] });
  });

  projects.forEach((p, i) => {
    if (!p.hero) return;
    loadTex(p.hero.replace(/.jpg$/, '-m.jpg')).then((t) => t || loadTex(p.hero)).then((hero) => {
      if (!hero) return; const m = picMats[i], ar = IW / IH, tr = hero.image.width / hero.image.height;
      hero.repeat.set(ar > tr ? 1 : ar / tr, ar > tr ? tr / ar : 1); hero.offset.set((1 - hero.repeat.x) / 2, (1 - hero.repeat.y) / 2);
      m.map = hero; m.color.set(0xffffff); m.needsUpdate = true;
    });
  });

  /* ---------- dust in the light ---------- */
  const NDUST = 150, dpos = new Float32Array(NDUST * 3), dseed = new Float32Array(NDUST);
  for (let i = 0; i < NDUST; i++) { dpos.set([(rnd() - 0.5) * 0.9, FY + 0.02 + rnd() * (WH - 0.04), 0.8 - rnd() * (ZE + 0.6)], i * 3); dseed[i] = rnd() * 6.28; }
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dpos.slice(), 3));
  const dust = new T.Points(dg, new T.PointsMaterial({ size: 0.0085, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.6, color: 0xfff0d6, sizeAttenuation: true, fog: false })); add(dust);

  /* ---------- lights for the frames ---------- */
  const hemi = new T.HemisphereLight(0xfff1de, 0x6b2a30, 1.55), sun = new T.DirectionalLight(0xffe6c8, 1.9); sun.position.set(-0.6, 1.2, 1.0);
  group.add(hemi, sun, sun.target);
  const lamp = new T.PointLight(0xffe2c0, 1.5, 1.6, 1.6); group.add(lamp);

  /* ---------- planar mirror for the floor ---------- */
  const mirror = { on: true, scale: 0.5, every: 1, _n: 0, ready: false };
  const rt = new T.WebGLRenderTarget(16, 16, { samples: 0 }); rt.texture.colorSpace = SRGB; floorMat.uniforms.uMirror.value = rt.texture;
  const mcam = new T.PerspectiveCamera(); mcam.matrixWorldAutoUpdate = false;
  const REF = new T.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * FY, 0, 0, 1, 0, 0, 0, 0, 1);
  const bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const clearC = new T.Color(0xf3e9da);
  mirror.size = (w, h) => rt.setSize(Math.max(8, Math.round(w * mirror.scale)), Math.max(8, Math.round(h * mirror.scale)));
  mirror.render = (renderer, scene, camera) => {
    if (!mirror.on) { floorMat.uniforms.uMix.value = 0.55; return; }
    floorMat.uniforms.uMix.value = 1;
    if (mirror.every > 1 && mirror.ready && (++mirror._n % mirror.every) !== 0) return;      // in-between frames reuse the last reflection (its matrix stays with it)
    mirror.ready = true;
    mcam.projectionMatrix.copy(camera.projectionMatrix); mcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mcam.matrixWorld.multiplyMatrices(REF, camera.matrixWorld); mcam.matrixWorldInverse.copy(mcam.matrixWorld).invert();
    floorMat.uniforms.uTexMat.value.multiplyMatrices(bias, mcam.projectionMatrix).multiply(mcam.matrixWorldInverse);
    const was = renderer.getRenderTarget(), ac = renderer.getClearColor(new T.Color()), aa = renderer.getClearAlpha();
    floor.visible = false; renderer.setRenderTarget(rt); renderer.setClearColor(clearC, 1); renderer.clear();
    renderer.render(scene, mcam); renderer.setRenderTarget(was); renderer.setClearColor(ac, aa); floor.visible = true;
  };

  const tmpV = new T.Vector3();
  function update(t, camera) {
    laserCore.opacity = 0.84 + 0.1 * Math.sin(t * 2.1); laserGlow.opacity = 0.23 + 0.05 * Math.sin(t * 2.1 + 1);
    floorMat.uniforms.uTime.value = t;
    lamp.position.set(camera.position.x * 0.5, 0.05, camera.position.z + 0.12);
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < NDUST; i++) { a.array[i * 3 + 1] = dpos[i * 3 + 1] + Math.sin(t * 0.25 + dseed[i]) * 0.012; a.array[i * 3] = dpos[i * 3] + Math.cos(t * 0.19 + dseed[i] * 1.7) * 0.01; }
    a.needsUpdate = true;
    group.updateMatrixWorld();
  }
  frames.forEach((f) => { f.world = () => f.local.map((c) => f.group.localToWorld(tmpV.set(c[0], c[1], c[2]).clone())); });
  /* ---------- fewer draw calls: static pieces that share a material (laser strips, glows, frame slabs...) become one mesh each.
     Phones are limited by draw calls, not triangles: this takes the hall from ~250 to ~60 draws per pass (and the floor reflection renders the scene a second time). ?nomerge=1 switches it off. ---------- */
  if (!/[?&]nomerge=1/.test(location.search)) {
    try {
      group.updateMatrixWorld(true);
      const inv = new T.Matrix4().copy(group.matrixWorld).invert(), buckets = new Map(), skip = new Set([floor]);
      group.traverse((m) => {
        if (!m.isMesh || m.isSkinnedMesh || skip.has(m) || m.children.length || Array.isArray(m.material) || !m.geometry || !m.geometry.index || !m.visible) return;
        const k = m.material.uuid + '|' + m.renderOrder;
        let b = buckets.get(k); if (!b) { b = []; buckets.set(k, b); } b.push(m);
      });
      buckets.forEach((list) => {
        if (list.length < 2) return;
        const geos = list.map((m) => { const g = m.geometry.clone(); g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, m.matrixWorld)); return g; });
        const mg = mergeGeometries(geos, false); if (!mg) return;
        const nm = new T.Mesh(mg, list[0].material); nm.renderOrder = list[0].renderOrder; nm.frustumCulled = false;
        group.add(nm); list.forEach((m) => { m.parent.remove(m); m.geometry.dispose(); });
      });
    } catch (e) { console.warn('hall merge skipped', e); }
  }
  return { group, frames, floor, mirror, update, hemi, sun };
}
