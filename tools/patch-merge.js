// one-off patch: merge static hall meshes that share a material (fewer draw calls). Run from the project root.
const fs = require('fs');
let s = fs.readFileSync('assets/js/hall3d.js', 'utf8');
const rep = (a, b) => { if (!s.includes(a)) throw new Error('missing: ' + a.slice(0, 80)); s = s.replace(a, () => b); };

rep(`export async function buildHall(T, o) {`, `import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';
export async function buildHall(T, o) {`);

rep(`  return { group, frames, floor, mirror, update, hemi, sun };
}`, `  /* ---------- fewer draw calls: static pieces that share a material (laser strips, glows, frame slabs...) become one mesh each.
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
}`);

fs.writeFileSync('assets/js/hall3d.js', s);
console.log('patched');
