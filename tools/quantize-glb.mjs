// Shrinks a GLB without any decoder: NORMAL -> int8 (normalised), TEXCOORD_0 -> uint16 (normalised), WEIGHTS_0 -> uint8 (normalised, re-summed to 255).
// Uses KHR_mesh_quantization, which GLTFLoader reads natively. Positions, morph targets, indices, joints, images and animation are left untouched.
// usage: node quantize-glb.mjs in.glb out.glb
import fs from 'node:fs';

const [inp, outp] = process.argv.slice(2);
const buf = fs.readFileSync(inp);
const jsonLen = buf.readUInt32LE(12);
const j = JSON.parse(buf.slice(20, 20 + jsonLen).toString('utf8'));
const binStart = 20 + jsonLen + 8;
const bin = buf.slice(binStart, binStart + buf.readUInt32LE(20 + jsonLen));

const CT = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readFloats(acc) {
  const bv = j.bufferViews[acc.bufferView], n = NC[acc.type], stride = bv.byteStride || n * 4;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0), out = new Float32Array(acc.count * n);
  for (let i = 0; i < acc.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = bin.readFloatLE(base + i * stride + k * 4);
  return out;
}

const extra = []; // new buffer views: {data: Buffer, stride}
const patches = new Map(); // accessor index -> new view index placeholder
let saved = 0;

function addView(data, stride) { extra.push({ data, stride }); return j.bufferViews.length + extra.length - 1; }

const todo = new Map(); // accessor idx -> kind
for (const m of j.meshes) for (const p of m.primitives) {
  if (p.attributes.NORMAL != null) todo.set(p.attributes.NORMAL, 'N');
  if (p.attributes.TEXCOORD_0 != null) todo.set(p.attributes.TEXCOORD_0, 'T');
  if (p.attributes.WEIGHTS_0 != null) todo.set(p.attributes.WEIGHTS_0, 'W');
}

for (const [ai, kind] of todo) {
  const acc = j.accessors[ai];
  if (acc.componentType !== 5126 || acc.sparse || acc.bufferView == null) continue;
  const f = readFloats(acc), cnt = acc.count;
  let out, stride, ct;
  if (kind === 'N') {            // int8 normalised, padded to 4 bytes
    out = Buffer.alloc(cnt * 4); stride = 4; ct = 5120;
    for (let i = 0; i < cnt; i++) {
      let x = f[i * 3], y = f[i * 3 + 1], z = f[i * 3 + 2]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
      out.writeInt8(Math.max(-127, Math.min(127, Math.round(x * 127))), i * 4);
      out.writeInt8(Math.max(-127, Math.min(127, Math.round(y * 127))), i * 4 + 1);
      out.writeInt8(Math.max(-127, Math.min(127, Math.round(z * 127))), i * 4 + 2);
    }
  } else if (kind === 'T') {     // uint16 normalised, only if every UV is inside 0..1
    let lo = Infinity, hi = -Infinity; for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; }
    if (lo < 0 || hi > 1) { console.log('skip UVs (range', lo, hi, ')'); continue; }
    out = Buffer.alloc(cnt * 4); stride = 4; ct = 5123;
    for (let i = 0; i < cnt * 2; i++) out.writeUInt16LE(Math.round(f[i] * 65535), i * 2);
  } else {                       // weights: uint8 normalised, largest-remainder so each vertex sums to exactly 255
    out = Buffer.alloc(cnt * 4); stride = 4; ct = 5121;
    for (let i = 0; i < cnt; i++) {
      const w = [0, 1, 2, 3].map(k => Math.max(0, f[i * 4 + k])); const s = w.reduce((a, b) => a + b, 0) || 1;
      const sc = w.map(v => v / s * 255), q = sc.map(Math.floor); let rem = 255 - q.reduce((a, b) => a + b, 0);
      const order = [0, 1, 2, 3].sort((a, b) => (sc[b] - q[b]) - (sc[a] - q[a]));
      for (let r = 0; r < rem; r++) q[order[r % 4]]++;
      for (let k = 0; k < 4; k++) out.writeUInt8(q[k], i * 4 + k);
    }
  }
  const vi = addView(out, stride);
  saved += cnt * NC[acc.type] * 4 - cnt * 4;
  patches.set(ai, { vi, ct });
}

// the pending patches need the final view indices, so apply them now, then rebuild the binary with only the views still in use
for (const [ai, { vi, ct }] of patches) {
  const acc = j.accessors[ai];
  acc.bufferView = vi; acc.byteOffset = 0; acc.componentType = ct; acc.normalized = true; delete acc.min; delete acc.max;
}
const allViews = j.bufferViews.concat(extra.map(e => ({ buffer: 0, byteLength: e.data.length, byteStride: e.stride, target: 34962, _data: e.data })));
const used = new Set();
for (const a of j.accessors) { if (a.bufferView != null) used.add(a.bufferView); if (a.sparse) { used.add(a.sparse.indices.bufferView); used.add(a.sparse.values.bufferView); } }
for (const im of j.images || []) if (im.bufferView != null) used.add(im.bufferView);
const remap = new Map(), chunks = []; let off = 0; const newViews = [];
allViews.forEach((bv, i) => {
  if (!used.has(i)) return;
  const data = bv._data || bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; }
  const nb = { ...bv }; delete nb._data; nb.byteOffset = off; newViews.push(nb); remap.set(i, newViews.length - 1);
  chunks.push(data); off += data.length;
});
for (const a of j.accessors) { if (a.bufferView != null) a.bufferView = remap.get(a.bufferView); if (a.sparse) { a.sparse.indices.bufferView = remap.get(a.sparse.indices.bufferView); a.sparse.values.bufferView = remap.get(a.sparse.values.bufferView); } }
for (const im of j.images || []) if (im.bufferView != null) im.bufferView = remap.get(im.bufferView);
j.bufferViews = newViews;
const newBin = Buffer.concat(chunks); const binPad = (4 - (newBin.length % 4)) % 4;
j.buffers = [{ byteLength: newBin.length + binPad }];
j.extensionsUsed = Array.from(new Set([...(j.extensionsUsed || []), 'KHR_mesh_quantization']));
j.extensionsRequired = Array.from(new Set([...(j.extensionsRequired || []), 'KHR_mesh_quantization']));
let js = Buffer.from(JSON.stringify(j), 'utf8'); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const binChunk = Buffer.concat([newBin, Buffer.alloc(binPad)]);
const head = Buffer.alloc(12); head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(12 + 8 + js.length + 8 + binChunk.length, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.write('JSON', 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binChunk.length, 0); bh.write('BIN\0', 4);
fs.writeFileSync(outp, Buffer.concat([head, jh, js, bh, binChunk]));
console.log('quantised', patches.size, 'accessors; attribute bytes saved ~', (saved / 1024).toFixed(0), 'KB;', buf.length, '->', fs.statSync(outp).size);
