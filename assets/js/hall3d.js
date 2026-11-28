/* The showroom as REAL 3D geometry (not a flat picture):
   marble floor with a live planar reflection, panelled wall, window wall with the city outside, velvet end wall with the gold-framed art,
   a crimson velvet ceiling with glowing laser lines and cove lights, six deep velvet portal frames that really stand in the hall
   (thick slabs, recessed pictures, glowing inner edges, floor labels, contact shadows), window light shafts and floating dust.
   Units: the hall is 1.0 wide (x -0.5..0.5), 6 long (z 0 to -6), floor at FLOORY, ceiling at CEILY (1 unit is about 10 m). */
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
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#ece3d6'); bg.addColorStop(0.5, '#e4d9ca'); bg.addColorStop(1, '#efe7da'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 26; i++) { const x = rnd() * W, y = rnd() * H, r = 90 + rnd() * 230, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(190,170,150,${0.10 + rnd() * 0.10})`); gr.addColorStop(1, 'rgba(190,170,150,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {                                       // veins
      let x = rnd() * W, y = rnd() * H, a = rnd() * 6.28; g.beginPath(); g.moveTo(x, y);
      const n = 6 + (rnd() * 10 | 0); for (let k = 0; k < n; k++) { a += (rnd() - 0.5) * 1.1; x += Math.cos(a) * (30 + rnd() * 60); y += Math.sin(a) * (30 + rnd() * 60); g.lineTo(x, y); }
      g.strokeStyle = `rgba(${110 + (rnd() * 40 | 0)},${95 + (rnd() * 30 | 0)},${85 + (rnd() * 30 | 0)},${0.05 + rnd() * 0.14})`; g.lineWidth = 0.6 + rnd() * 2.4; g.stroke();
    }
  }, [2, 14]);
  const panelTex = canvasTex(512, 512, (g, W, H) => {
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#d9cdbb'); bg.addColorStop(0.18, '#efe6d6'); bg.addColorStop(0.7, '#f4ecde'); bg.addColorStop(1, '#e2d6c3'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(150,120,90,0.55)'; g.lineWidth = 3; g.strokeRect(40, 64, W - 80, H - 128);
    g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 2; g.strokeRect(46, 70, W - 92, H - 140);
    g.strokeStyle = 'rgba(150,120,90,0.35)'; g.lineWidth = 2; g.strokeRect(78, 104, W - 156, H - 208);
    g.fillStyle = 'rgba(120,90,60,0.18)'; g.fillRect(0, H - 34, W, 34);                          // skirting
  }, [LEN / 0.55, 1]);
  const skyTex = canvasTex(1024, 256, (g, W, H) => {
    const sk = g.createLinearGradient(0, 0, 0, H); sk.addColorStop(0, '#bfdcef'); sk.addColorStop(0.5, '#e8f1f2'); sk.addColorStop(0.56, '#9cc4d6'); sk.addColorStop(1, '#6fa6c0'); g.fillStyle = sk; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) { const x = rnd() * W, w = 14 + rnd() * 40, h = 20 + rnd() * 70; g.fillStyle = `rgba(${150 + (rnd() * 40 | 0)},${170 + (rnd() * 30 | 0)},${185 + (rnd() * 30 | 0)},0.55)`; g.fillRect(x, H * 0.56 - h, w, h); }
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let i = 0; i < 6; i++) g.fillRect(rnd() * W, H * 0.56 + 6 + rnd() * 60, 60 + rnd() * 120, 2);
  }, [LEN / 1.4, 1]);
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
        float k = (0.14 + 0.40 * fres) * uMix;
        vec3 c = mix(m * 0.97, r, k);
        c += vec3(0.05, 0.03, 0.02) * smoothstep(-1.0, -5.0, vW.z) * 0.0;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(HW * 2, LEN), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, FY, (Z0 - ZE) / 2); add(floor);
  [-0.19, 0.19].forEach((x) => { const s = quad(0.0045, LEN, basic({ color: 0xd9c7a2, transparent: true, opacity: 0.9, fog: true })); s.rotation.x = -Math.PI / 2; s.position.set(x, FY + 0.0004, (Z0 - ZE) / 2); add(s); });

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
  const laserCore = addBlend({ color: 0xff3a4c, opacity: 0.95 }), laserGlow = addBlend({ map: stripTex, color: 0xff2638, opacity: 0.34 });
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
  const artTex = await new Promise((res) => new T.TextureLoader().load(base + 'assets/img/hall-art.jpg?v=1', (t) => { t.colorSpace = SRGB; t.anisotropy = aniso; res(t); }, undefined, () => res(null)));
  if (artTex) { const art = quad(0.43, 0.352, basic({ map: artTex, fog: true })); art.position.set(0, 0.137, -ZE + 0.004); add(art); }
  const spot = quad(0.9, 0.7, addBlend({ map: glowTex, color: 0xffd9a8, opacity: 0.35 })); spot.position.set(0, 0.12, -ZE + 0.02); add(spot);
  const baseGlow = quad(HW * 2, 0.03, addBlend({ map: stripTex, color: 0xffe2b8, opacity: 0.8 })); baseGlow.position.set(0, FY + 0.012, -ZE + 0.003); add(baseGlow);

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
  const velvetFrame = velvet('#73121f', 256, 256, 18);
  const frameMat = new T.MeshPhysicalMaterial({ map: velvetFrame, color: 0xffffff, roughness: 0.88, metalness: 0, sheen: 1, sheenColor: new T.Color(0xff6b7a), sheenRoughness: 0.55 });
  const innerMat = new T.MeshStandardMaterial({ color: 0x4a0a14, roughness: 1 });
  const tl = new T.TextureLoader();
  const loadTex = (u) => new Promise((res) => tl.load(base + u, (t) => { t.colorSpace = SRGB; t.anisotropy = aniso; res(t); }, undefined, () => res(null)));
  const heroes = await Promise.all(projects.map((p) => (p.hero ? loadTex(p.hero) : Promise.resolve(null))));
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
    const hero = heroes[i], pic = quad(IW, IH, basic({ map: hero || null, color: hero ? 0xffffff : 0xe9dccb, toneMapped: false, fog: false }));
    if (hero) { const ar = IW / IH, tr = hero.image.width / hero.image.height; hero.repeat.set(ar > tr ? 1 : ar / tr, ar > tr ? tr / ar : 1); hero.offset.set((1 - hero.repeat.x) / 2, (1 - hero.repeat.y) / 2); }
    pic.position.set(0, OH / 2, -DP / 2 + 0.006); g.add(pic);
    const sheen = quad(IW, IH, addBlend({ map: stripTex, color: 0xffffff, opacity: 0.08 })); sheen.position.set(0, OH / 2, DP / 2 - 0.004); sheen.rotation.z = 0.5; g.add(sheen);
    const lz = DP / 2 + 0.0008, lw = 0.0042, glow = addBlend({ map: glowTex, color: 0xff2e42, opacity: 0.32 }), core = addBlend({ color: 0xff5a68, opacity: 0.95 });
    [[0, OH - BD, IW + 0.004, lw], [0, BD, IW + 0.004, lw], [-IW / 2, OH / 2, lw, IH], [IW / 2, OH / 2, lw, IH]].forEach(([x, y, w, h]) => {
      const c = quad(w, h, core); c.position.set(x, y, lz); g.add(c);
      const gl = quad(w > lw ? w + 0.02 : 0.026, h > lw ? h + 0.02 : 0.026, glow); gl.position.set(x, y, lz - 0.0004); g.add(gl);
    });
    const sh = quad(OW * 2.4, OW * 1.4, basic({ map: shadowTex, transparent: true, depthWrite: false, fog: false })); sh.rotation.x = -Math.PI / 2; sh.position.set(0, 0.0007, 0.02); sh.rotation.z = 0; g.add(sh);
    const lab = quad(0.34, 0.34 * 192 / 1024, basic({ map: labelTex(p.floorName || p.name), transparent: true, depthWrite: false, fog: true }));
    lab.rotation.x = -Math.PI / 2; const nz = Math.cos(FACE), nx = -Math.sin(FACE) * side; lab.position.set(side * XC + nx * 0.22 - side * 0.0, FY + 0.0012, -z0 + nz * 0.22); group.add(lab);
    frames.push({ slug: p.slug, pair, group: g, local: [[-OW / 2, 0, DP / 2], [OW / 2, 0, DP / 2], [OW / 2, OH, DP / 2], [-OW / 2, OH, DP / 2]], lasers: [glow, core] });
  });

  /* ---------- dust in the light ---------- */
  const NDUST = 150, dpos = new Float32Array(NDUST * 3), dseed = new Float32Array(NDUST);
  for (let i = 0; i < NDUST; i++) { dpos.set([(rnd() - 0.5) * 0.9, FY + 0.02 + rnd() * (WH - 0.04), 0.8 - rnd() * (ZE + 0.6)], i * 3); dseed[i] = rnd() * 6.28; }
  const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dpos.slice(), 3));
  const dust = new T.Points(dg, new T.PointsMaterial({ size: 0.0085, map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.6, color: 0xfff0d6, sizeAttenuation: true, fog: false })); add(dust);

  /* ---------- lights for the frames ---------- */
  const hemi = new T.HemisphereLight(0xfff1de, 0x6b2a30, 1.55), sun = new T.DirectionalLight(0xffe6c8, 1.9); sun.position.set(-0.6, 1.2, 1.0);
  group.add(hemi, sun, sun.target);
  const lamp = new T.PointLight(0xffe2c0, 2.2, 1.6, 1.6); group.add(lamp);

  /* ---------- planar mirror for the floor ---------- */
  const mirror = { on: true, scale: 0.5 };
  const rt = new T.WebGLRenderTarget(16, 16, { samples: 0 }); rt.texture.colorSpace = SRGB; floorMat.uniforms.uMirror.value = rt.texture;
  const mcam = new T.PerspectiveCamera(); mcam.matrixWorldAutoUpdate = false;
  const REF = new T.Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * FY, 0, 0, 1, 0, 0, 0, 0, 1);
  const bias = new T.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const clearC = new T.Color(0xf3e9da);
  mirror.size = (w, h) => rt.setSize(Math.max(8, Math.round(w * mirror.scale)), Math.max(8, Math.round(h * mirror.scale)));
  mirror.render = (renderer, scene, camera) => {
    if (!mirror.on) { floorMat.uniforms.uMix.value = 0.55; return; }
    floorMat.uniforms.uMix.value = 1;
    mcam.projectionMatrix.copy(camera.projectionMatrix); mcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    mcam.matrixWorld.multiplyMatrices(REF, camera.matrixWorld); mcam.matrixWorldInverse.copy(mcam.matrixWorld).invert();
    floorMat.uniforms.uTexMat.value.multiplyMatrices(bias, mcam.projectionMatrix).multiply(mcam.matrixWorldInverse);
    const was = renderer.getRenderTarget(), ac = renderer.getClearColor(new T.Color()), aa = renderer.getClearAlpha();
    floor.visible = false; renderer.setRenderTarget(rt); renderer.setClearColor(clearC, 1); renderer.clear();
    renderer.render(scene, mcam); renderer.setRenderTarget(was); renderer.setClearColor(ac, aa); floor.visible = true;
  };

  const tmpV = new T.Vector3();
  function update(t, camera) {
    laserCore.opacity = 0.88 + 0.1 * Math.sin(t * 2.1); laserGlow.opacity = 0.32 + 0.06 * Math.sin(t * 2.1 + 1);
    floorMat.uniforms.uTime.value = t;
    lamp.position.set(camera.position.x * 0.5, 0.05, camera.position.z - 0.5);
    const a = dust.geometry.attributes.position;
    for (let i = 0; i < NDUST; i++) { a.array[i * 3 + 1] = dpos[i * 3 + 1] + Math.sin(t * 0.25 + dseed[i]) * 0.012; a.array[i * 3] = dpos[i * 3] + Math.cos(t * 0.19 + dseed[i] * 1.7) * 0.01; }
    a.needsUpdate = true;
    group.updateMatrixWorld();
  }
  frames.forEach((f) => { f.world = () => f.local.map((c) => f.group.localToWorld(tmpV.set(c[0], c[1], c[2]).clone())); });
  return { group, frames, floor, mirror, update, hemi, sun };
}
