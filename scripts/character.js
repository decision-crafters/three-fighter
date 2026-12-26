// Data-driven character builder: extra bone chains (wings, tails, crests), rigid accessories,
// body shaping and toggleable effects, all described in a character JSON file.
// Everything is placed in CHARACTER SPACE: +X = character's left, +Y = up, +Z = forward (screen right).
// Positions and sizes are fractions of the model's rest height unless "units": "model".
import * as THREE from 'three';

// Bone names used by common rigs -> the canonical names used in move JSON.
export const BONE_ALIASES = {
  hips: 'hips', pelvis: 'hips',
  spine: 'spine', abdomen: 'spine',
  spine2: 'chest', torso: 'chest', chest: 'chest', upperchest: 'chest',
  head: 'head',
  leftarm: 'upperarml', upperarml: 'upperarml',
  leftforearm: 'lowerarml', lowerarml: 'lowerarml',
  lefthand: 'handl', fistl: 'handl', handl: 'handl',
  rightarm: 'upperarmr', upperarmr: 'upperarmr',
  rightforearm: 'lowerarmr', lowerarmr: 'lowerarmr',
  righthand: 'handr', fistr: 'handr', handr: 'handr',
  leftupleg: 'upperlegl', upperlegl: 'upperlegl', thighl: 'upperlegl',
  leftleg: 'lowerlegl', lowerlegl: 'lowerlegl',
  leftfoot: 'footl', footl: 'footl',
  lefttoebase: 'toesl', toesl: 'toesl',
  rightupleg: 'upperlegr', upperlegr: 'upperlegr', thighr: 'upperlegr',
  rightleg: 'lowerlegr', lowerlegr: 'lowerlegr',
  rightfoot: 'footr', footr: 'footr',
  righttoebase: 'toesr', toesr: 'toesr',
};
const key = (n) => String(n).replace(/[^a-z0-9]/gi, '').toLowerCase();

export function canonicalRename(model, bones, extra = {}) {
  const map = { ...BONE_ALIASES };
  for (const [k, v] of Object.entries(extra)) map[key(k)] = v;
  const all = [];
  model.traverse((o) => { if (o.isBone) all.push(o); });
  const taken = new Set(all.map((b) => b.name));
  for (const b of all) {
    const want = map[key(b.name)];
    if (!want || want === b.name) continue;
    if (taken.has(want) && all.some((o) => o !== b && o.name === want)) continue; // don't collide
    taken.delete(b.name); b.name = want; taken.add(want);
  }
  for (const k of Object.keys(bones)) delete bones[k];
  for (const b of all) bones[b.name] = b;
}

const col = (c) => new THREE.Color(c ?? '#cccccc');

export function buildCharacter(model, bones, cfg, grad, makeOutline) {
  const T = THREE;
  canonicalRename(model, bones, cfg.boneMap ?? {});
  model.updateMatrixWorld(true);

  // rest height of the skinned body (before accessories), used as the unit for all sizes
  const box = new T.Box3();
  model.traverse((o) => { if (o.isMesh && o.visible && !o.userData.isOutline) box.expandByObject(o); });
  const H = box.max.y - Math.min(0, box.min.y);
  const U = cfg.units === 'model' ? 1 : H;
  let bodyBox = box.clone();

  const findBone = (n) => bones[n] ?? bones[key(n)] ?? Object.values(bones).find((b) => key(b.name) === key(n));
  const report = { height: H, chains: [], parts: 0, warnings: [] };

  // ---------- body shaping: radial thickening around each bone, optional head collapse ----------
  const body = cfg.body ?? {};
  if (body.thicken || body.collapseHead || body.colors) {
    const meshes = [];
    model.traverse((o) => { if (o.isSkinnedMesh && !o.userData.isOutline) meshes.push(o); });
    const thicken = Object.entries(body.thicken ?? {}).map(([pat, f]) => [new RegExp(pat, 'i'), Array.isArray(f) ? f : [f, f, f]]);
    const rawColors = body.colors ?? [];
    const colorList = Array.isArray(rawColors) ? rawColors.map((c) => [c.bones, c]) : Object.entries(rawColors).map(([k, v]) => [k, typeof v === 'string' ? { color: v } : v]);
    const colors = colorList.map(([pat, c]) => [new RegExp(pat, 'i'), c]);
    for (const m of meshes) {
      const g = m.geometry;
      const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position;
      if (!si || !sw) continue;
      const inv = m.matrixWorld.clone().invert();
      const centers = m.skeleton.bones.map((sb) => { const p = new T.Vector3(); sb.getWorldPosition(p); return p.applyMatrix4(inv); });
      const headBone = findBone('head');
      let headLocal = null;
      if (headBone) { headLocal = new T.Vector3(); headBone.getWorldPosition(headLocal); headLocal.applyMatrix4(inv); }
      const cols = colors.length ? new Float32Array(pos.count * 3) : null;
      const wp = new T.Vector3();
      for (let i = 0; i < pos.count; i++) {
        let bw = -1, bk = 0;
        for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bk = k; } }
        const bIdx = si.getComponent(i, bk);
        const bName = m.skeleton.bones[bIdx].name;
        wp.fromBufferAttribute(pos, i); m.applyBoneTransform(i, wp); m.localToWorld(wp);
        const collapse = body.collapseHead && headLocal && new RegExp(body.collapseHead.bones ?? '^head$', 'i').test(bName);
        if (collapse) {
          // shrink the human head INTO the skull in geometry space; the head bone keeps scale 1, so
          // accessories attached to it are not shrunk (unlike the old head.scale = 0.001 hack)
          const s = body.collapseHead.factor ?? 0.12;
          pos.setXYZ(i, headLocal.x + (pos.getX(i) - headLocal.x) * s, headLocal.y + (pos.getY(i) - headLocal.y) * s, headLocal.z + (pos.getZ(i) - headLocal.z) * s);
        } else {
          const hit = thicken.find(([re]) => re.test(bName));
          if (hit) {
            const [fx, fy, fz] = hit[1], bc = centers[bIdx];
            pos.setXYZ(i, bc.x + (pos.getX(i) - bc.x) * fx, bc.y + (pos.getY(i) - bc.y) * fy, bc.z + (pos.getZ(i) - bc.z) * fz);
          }
        }
        if (cols) {
          const hit = colors.find(([re, c]) => re.test(bName) && (c.below === undefined || wp.y < c.below * H) && (c.above === undefined || wp.y >= c.above * H));
          const c = col(hit ? hit[1].color : (body.defaultColor ?? '#cccccc'));
          cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
        }
      }
      pos.needsUpdate = true;
      g.computeVertexNormals();
      if (cols) { g.setAttribute('color', new T.BufferAttribute(cols, 3)); m.material.vertexColors = true; m.material.color.setHex(0xffffff); m.material.map = null; m.material.needsUpdate = true; }
    }
  }

  // body box AFTER shaping, so camera fitting uses the final body size
  bodyBox = new T.Box3();
  model.updateMatrixWorld(true);
  model.traverse((o) => { if (o.isMesh && o.visible && !o.userData.isOutline) { o.geometry.computeBoundingBox(); bodyBox.expandByObject(o); } });

  // ---------- helpers ----------
  // group attached to a bone whose local axes match character space and whose scale is 1
  function attachGroup(bone) {
    const grp = new T.Group();
    bone.add(grp);
    bone.updateWorldMatrix(true, false);
    const q = new T.Quaternion(); bone.getWorldQuaternion(q);
    const s = new T.Vector3(); bone.getWorldScale(s);
    grp.quaternion.copy(q.invert());
    grp.scale.set(1 / s.x, 1 / s.y, 1 / s.z);
    return grp;
  }
  // real child bone at a character-space offset, axes aligned to character space
  function addCharBone(parentBone, name, off) {
    parentBone.updateWorldMatrix(true, false);
    const pq = new T.Quaternion(); parentBone.getWorldQuaternion(pq);
    const ps = new T.Vector3(); parentBone.getWorldScale(ps);
    const inv = pq.clone().invert();
    const bone = new T.Bone();
    bone.name = name;
    const lo = new T.Vector3(...off).multiplyScalar(U).applyQuaternion(inv);
    bone.position.set(lo.x / ps.x, lo.y / ps.y, lo.z / ps.z);
    bone.quaternion.copy(inv);
    bone.scale.set(1 / ps.x, 1 / ps.y, 1 / ps.z);
    parentBone.add(bone);
    bone.updateWorldMatrix(true, false);
    bones[name] = bone;
    return bone;
  }
  const D = Math.PI / 180;
  function geometry(p) {
    const s = (v, d = 1) => (v ?? d) * U;
    switch (p.shape ?? 'sphere') {
      case 'sphere': { const g = new T.SphereGeometry(s(p.radius, 0.05), p.segments ?? 10, Math.max(4, (p.segments ?? 10) - 2)); return g; }
      case 'box': return new T.BoxGeometry(s(p.size?.[0], 0.1), s(p.size?.[1], 0.1), s(p.size?.[2], 0.1));
      case 'cylinder': return new T.CylinderGeometry(s(p.radiusTop ?? p.radius, 0.03), s(p.radiusBottom ?? p.radius, 0.03), s(p.length, 0.1), p.segments ?? 8);
      case 'cone': { const L = s(p.length, 0.1); const g = new T.ConeGeometry(s(p.radius, 0.03), L, p.segments ?? 6); if (p.baseAtOrigin !== false) g.translate(0, -L / 2, 0); return g; }
      case 'feather': {
        const L = s(p.length, 0.2), W = s(p.width, 0.06), th = p.thick ?? 0.24;
        const sh = new T.Shape();
        sh.moveTo(0, 0);
        sh.quadraticCurveTo(W * 0.58, L * 0.32, W * 0.14, L);
        sh.quadraticCurveTo(0, L * 1.05, -W * 0.14, L);
        sh.quadraticCurveTo(-W * 0.58, L * 0.32, 0, 0);
        const g = new T.ExtrudeGeometry(sh, { depth: W * th, bevelEnabled: false, curveSegments: 5 });
        g.translate(0, 0, -W * th / 2);
        return g;
      }
      default: throw new Error('unknown part shape: ' + p.shape);
    }
  }
  const extras = [];
  function addPart(parent, p) {
    const mat = new T.MeshToonMaterial({ color: col(p.color), emissive: col(p.emissive ?? '#000000'), gradientMap: grad });
    const mesh = new T.Mesh(geometry(p), mat);
    mesh.position.set(...(p.pos ?? [0, 0, 0]).map((v) => v * U));
    mesh.rotation.set(...(p.rot ?? [0, 0, 0]).map((v) => v * D));
    mesh.scale.set(...(p.scale ?? [1, 1, 1]));
    mesh.userData.keep = true;
    parent.add(mesh);
    if (p.outline !== false) {
      const o = makeOutline(mesh);
      o.position.copy(mesh.position); o.rotation.copy(mesh.rotation); o.scale.copy(mesh.scale);
      parent.add(o);
    }
    extras.push(mesh);
    report.parts++;
    return mesh;
  }
  // sleeve: cylinder stretched between two bones (bracers, greaves)
  function addSleeve(sl) {
    const pb = findBone(sl.from), cb = findBone(sl.to);
    if (!pb || !cb) { report.warnings.push('sleeve bones not found: ' + sl.from + ' -> ' + sl.to); return; }
    pb.updateWorldMatrix(true, false); cb.updateWorldMatrix(true, false);
    const pW = new T.Vector3(); pb.getWorldPosition(pW);
    const cW = new T.Vector3(); cb.getWorldPosition(cW);
    const dir = cW.clone().sub(pW), len = dir.length();
    const a = sl.start ?? 0.2, b = sl.end ?? 0.9;
    const grp = attachGroup(pb);
    const geo = new T.CylinderGeometry((sl.radiusTop ?? 0.04) * U, (sl.radiusBottom ?? 0.035) * U, len * (b - a), 8);
    const mesh = new T.Mesh(geo, new T.MeshToonMaterial({ color: col(sl.color), gradientMap: grad }));
    mesh.position.copy(dir.clone().multiplyScalar((a + b) / 2));
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), dir.clone().normalize());
    mesh.userData.keep = true;
    grp.add(mesh);
    if (sl.outline !== false) { const o = makeOutline(mesh); o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); grp.add(o); }
    extras.push(mesh); report.parts++;
  }

  // ---------- chains: parent-first, each bone offset from the previous one ----------
  for (const ch of cfg.chains ?? []) {
    let parent = findBone(ch.parent);
    if (!parent) { report.warnings.push('chain parent not found: ' + ch.parent); continue; }
    const names = [];
    for (const b of ch.bones ?? []) {
      if (bones[b.name]) { report.warnings.push('chain bone name already exists: ' + b.name); parent = bones[b.name]; continue; }
      parent = addCharBone(parent, b.name, b.offset ?? [0, 0, 0]);
      names.push(b.name);
      for (const p of b.parts ?? []) addPart(parent, p);
    }
    report.chains.push({ parent: ch.parent, bones: names });
  }
  // ---------- rigid accessories on existing or chain bones ----------
  const groups = {};
  const groupFor = (boneName) => { const b = findBone(boneName); if (!b) { report.warnings.push('attach bone not found: ' + boneName); return null; } return (groups[b.name] ??= attachGroup(b)); };
  for (const p of cfg.parts ?? []) { const g = groupFor(p.attach); if (g) addPart(g, p); }
  for (const sl of cfg.sleeves ?? []) addSleeve(sl);

  // ---------- toggleable effects: shown only on keys whose "fx" names them ----------
  const fx = {};
  for (const [name, list] of Object.entries(cfg.fx ?? {})) {
    fx[name] = [];
    for (const p of list) {
      const targets = p.attachAll ? Object.keys(bones).filter((n) => new RegExp(p.attachAll).test(n)) : [p.attach];
      for (const t of targets) {
        const b = findBone(t); if (!b) { report.warnings.push('fx attach bone not found: ' + t); continue; }
        const holder = new T.Group(); holder.visible = false;
        // fx on chain bones: attach directly (chain bones are already character-aligned)
        if ((cfg.chains ?? []).some((c) => (c.bones ?? []).some((x) => x.name === b.name))) b.add(holder); else attachGroup(b).add(holder);
        addPart(holder, { ...p, outline: p.outline ?? false });
        fx[name].push(holder);
      }
    }
  }
  window.setFx = (mode) => { for (const [n, hs] of Object.entries(fx)) for (const h of hs) h.visible = n === mode; };

  model.updateMatrixWorld(true);
  report.customBones = Object.values(report.chains).flatMap((c) => c.bones);
  report.bodyBox = bodyBox;
  return report;
}
