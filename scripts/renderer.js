// Options arrive as query params: ?character=<json url>&shading=cel|toon|anime&height=<px>&axis=<px>
const PARAMS = new URLSearchParams(location.search);
let CHARCFG = null;
import * as THREE from 'three';
import { OutlineEffect } from 'three/addons/effects/OutlineEffect.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildCharacter, canonicalRename } from './character.js';

// Fighter render target: 320x240 localcoord frame, supersampled SSx.
const CFG = { W: 320, H: 240, SS: 3, targetHeight: 205, groundY: 228, axisX: 120, outline: 0.012 };
window.CFG = CFG;
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
renderer.setSize(CFG.W * CFG.SS, CFG.H * CFG.SS, false);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NoToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
window.THREE = THREE; window.scene = scene;

// The anime preset uses one key and a view-dependent rim, with screen-space ink.
let inkEffect, fresnel;
function drawScene() {
  (inkEffect ?? renderer).render(scene, camera);
}

function addAnimeRim(material, options) {
  const color = new THREE.Color(options.color);
  material.onBeforeCompile = shader => {
    shader.uniforms.animeRimColor = { value: color };
    shader.uniforms.animeRimStrength = { value: options.strength };
    // Three computes normals in view space. The orthographic camera looks
    // along -Z at every pixel. Keep the narrow band on the upper/back edge.
    shader.fragmentShader = `
      uniform vec3 animeRimColor;
      uniform float animeRimStrength;
    ` + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float grazing = 1.0 - clamp(normal.z, 0.0, 1.0);
      float band = smoothstep(0.24, 0.31, grazing * grazing);
      float facingLight = smoothstep(0.15, 0.42, dot(normal.xy, vec2(-0.8, 0.6)));
      outgoingLight += animeRimColor * (animeRimStrength * band * facingLight);
      #include <opaque_fragment>
    `);
  };
}

const SHADING = {
  anime: { bands: [60, 140, 255], key: { color: 0xffffff, intensity: 2.7, pos: [-0.6, 1.2, 1] },
           fill: { color: 0xffffff, intensity: 0.4 }, fresnel: { color: '#ffbe47', strength: 0.95 },
           ink: { color: '#100d26', thickness: 0.006 } },
  toon: { bands: [70, 150, 255], key: { color: 0xffffff, intensity: 2.6, pos: [-0.6, 1.2, 1.0] } },
  cel: { bands: [52, 152, 255], key: { color: 0xfff4e0, intensity: 1.85, pos: [-0.7, 1.15, 0.95] },
         rim: { color: 0xffaa38, intensity: 1.35, pos: [0.45, 1.35, -1.25] }, fill: { color: 0x3a2848, intensity: 0.32 } },
};
const grad = new THREE.DataTexture(new Uint8Array([70, 150, 255]), 3, 1, THREE.RedFormat);
grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
const lights = [];
const hex = (c) => (typeof c === 'string' ? parseInt(c.replace('#', ''), 16) : c);
window.setShading = (opt = {}) => {
  const base = SHADING[opt.preset ?? 'toon'] ?? SHADING.toon;
  const pick = (k) => (opt[k] === null ? undefined : { ...(base[k] ?? {}), ...(opt[k] ?? {}) });
  const bands = Array.isArray(opt.bands) ? opt.bands : base.bands;
  if (bands.length !== 3 || !bands.every(b => Number.isInteger(b) && b >= 0 && b <= 255)) {
    throw new Error('shading.bands requires three byte values');
  }
  const ink = pick('ink');
  inkEffect = ink?.thickness ? new OutlineEffect(renderer, {
    defaultThickness: ink.thickness, defaultColor: new THREE.Color(ink.color).toArray(),
  }) : null;
  fresnel = pick('fresnel');
  grad.image.data.set(bands); grad.needsUpdate = true;
  for (const l of lights) scene.remove(l);
  lights.length = 0;
  const keyL = pick('key'), rimL = pick('rim'), fillL = pick('fill');
  if (keyL?.pos) { const l = new THREE.DirectionalLight(hex(keyL.color), keyL.intensity); l.position.set(...keyL.pos); lights.push(l); }
  if (rimL?.pos) { const l = new THREE.DirectionalLight(hex(rimL.color), rimL.intensity); l.position.set(...rimL.pos); lights.push(l); }
  if (fillL?.color !== undefined) lights.push(new THREE.AmbientLight(hex(fillL.color), fillL.intensity));
  scene.add(...lights);
  window.shadingInfo = { preset: opt.preset ?? 'toon', bands };
};
window.setShading({ preset: 'toon' });

// side camera on the character's right (-X), looking along +X, so the model (facing +Z) faces screen right
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
camera.position.set(-10, 0, 0); camera.lookAt(0, 0, 0);
window.camera = camera;

const loader = new GLTFLoader();
const restRoot = new THREE.Vector3();
let bones = {}, rest = {}, restPos = {}, model, mixer;
const HIDE = /Sword|Shield/i;

function makeOutline(mesh) {
  const mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog ? {} : {}, { uThick: { value: CFG.outline } }]),
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform float uThick;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        transformed += normalize(objectNormal) * uThick;
        #include <project_vertex>
      }`,
    fragmentShader: `void main() { gl_FragColor = vec4(0.043, 0.027, 0.063, 1.0); }`,
    side: THREE.BackSide,
  });
  mat.uniforms.uThick = { value: CFG.outline };
  const o = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, mat) : new THREE.Mesh(mesh.geometry, mat);
  if (mesh.isSkinnedMesh) o.bind(mesh.skeleton, mesh.bindMatrix);
  o.name = mesh.name + '_outline'; o.userData.isOutline = true;
  return o;
}

window.loadModel = async (url) => {
  if (PARAMS.get('character')) { const r = await fetch(PARAMS.get('character')); if (!r.ok) throw new Error('character config not found: ' + PARAMS.get('character')); CHARCFG = await r.json(); }
  const override = PARAMS.get('shading');
  window.setShading(override ? { preset: override } : CHARCFG?.shading);
  return loadModelInner(url);
};
const loadModelInner = (url) => new Promise((res, rej) => loader.load(url, (g) => {
  model = g.scene;
  const meshes = [];
  model.traverse((o) => { if (o.isMesh) meshes.push(o); if (o.isBone) bones[o.name] = o; });
  for (const m of meshes) {
    if (HIDE.test(m.name)) { m.visible = false; continue; }
    const src = m.material;
    m.material = new THREE.MeshToonMaterial({ map: src.map || null, color: src.color ? src.color.clone() : new THREE.Color(0xffffff), gradientMap: grad });
    if (src.map) { src.map.magFilter = THREE.NearestFilter; src.map.minFilter = THREE.NearestFilter; src.map.colorSpace = THREE.SRGBColorSpace; }
    if (!inkEffect) m.parent.add(makeOutline(m));
    m.userData.keep = true;
  }
  scene.add(model);
  mixer = new THREE.AnimationMixer(model);
  const idle = g.animations.find(a => a.name === 'Idle') || g.animations.find(a => /(^|\|)Idle$/i.test(a.name)) || g.animations[0];
  mixer.clipAction(idle).play(); mixer.setTime(0);
  model.updateMatrixWorld(true);
  restRoot.copy(model.position);
  canonicalRename(model, bones, {});
  window.characterReport = null;
  if (CHARCFG) {
    window.characterReport = buildCharacter(model, bones, CHARCFG, grad, inkEffect ? null : makeOutline);
  }
  if (fresnel?.strength) {
    model.traverse(o => {
      if (o.material?.isMeshToonMaterial) addAnimeRim(o.material, fresnel);
    });
  }
  for (const k in bones) { rest[k] = bones[k].quaternion.clone(); restPos[k] = bones[k].position.clone(); }
  // fit camera: measure visible bounds in rest pose
  const box = new THREE.Box3();
  model.traverseVisible(o => { if (o.isMesh && !o.userData.isOutline) { o.computeBoundingBox?.(); box.expandByObject(o); } });
  window.restBox = box;
  window.fullRestBox = box.clone();
  if (CHARCFG?.fit === 'body' && window.characterReport?.bodyBox) box.copy(window.characterReport.bodyBox);
  const hgt = box.max.y - Math.min(0, box.min.y);
  if (CHARCFG?.camera?.targetHeight) CFG.targetHeight = CHARCFG.camera.targetHeight;
  if (CHARCFG?.camera?.axisX) CFG.axisX = CHARCFG.camera.axisX;
  if (CHARCFG?.camera?.groundY) CFG.groundY = CHARCFG.camera.groundY;
  if (PARAMS.get('height')) CFG.targetHeight = Number(PARAMS.get('height'));
  const ppu = CFG.targetHeight / hgt; // pixels per model unit
  CFG.ppu = ppu;
  const halfH = (CFG.H / ppu) / 2, halfW = (CFG.W / ppu) / 2;
  // vertical: ground (y=0) at CFG.groundY from top
  const yTop = CFG.groundY / ppu, yBot = yTop - CFG.H / ppu;
  // horizontal: model z=0 (root) at axisX; screen right = +Z
  const zLeft = -CFG.axisX / ppu, zRight = zLeft + CFG.W / ppu;
  camera.top = yTop; camera.bottom = yBot; camera.left = zLeft; camera.right = zRight;
  camera.updateProjectionMatrix();
  window.anims = g.animations.map(a => a.name);
  res({ bones: Object.keys(bones), anims: window.anims, hgt, ppu, character: window.characterReport ? { chains: window.characterReport.chains, parts: window.characterReport.parts, warnings: window.characterReport.warnings } : null, shading: window.shadingInfo });
}, undefined, rej));


window.resetPose = () => {
  model.position.copy(restRoot);
  for (const k in bones) {
    bones[k].quaternion.copy(rest[k]);
    bones[k].position.copy(restPos[k]);
  }
  if (window.setFx) window.setFx(null);
  model.updateMatrixWorld(true);
};

// pose: { boneName: { rot: [rx, ry, rz] degrees, space: 'character' }, ... , _move: { hips: [dx, dy, dz] } }
// character space: +X = character's left, +Y = up, +Z = forward (the way the model faces).
// rot is an XYZ Euler rotation in character space, applied on top of the rest orientation (world-space premultiply).
const ORDER = [];
function boneOrder() { if (ORDER.length) return ORDER; const walk = (o) => { if (o.isBone) ORDER.push(o.name); o.children.forEach(walk); }; model.traverse(o => { if (o.isBone && !(o.parent && o.parent.isBone)) walk(o); }); return ORDER; }
window.applyPose = (pose) => {
  window.resetPose();
  if (window.setFx) window.setFx(pose._fx || null);
  const order = boneOrder();
  for (const name of order) {
    const spec = pose[name]; if (!spec) continue;
    const b = bones[name];
    if (spec.move) { // translation offset in character space, converted to parent local space
      const pq = new THREE.Quaternion(); b.parent.getWorldQuaternion(pq);
      const ps = new THREE.Vector3(); b.parent.getWorldScale(ps);
      const d = new THREE.Vector3(...spec.move).applyQuaternion(pq.invert());
      d.set(d.x / ps.x, d.y / ps.y, d.z / ps.z);
      b.position.add(d);
    }
    if (spec.rot) {
      const [rx, ry, rz] = spec.rot.map(v => v * Math.PI / 180);
      const delta = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'XYZ'));
      const pw = new THREE.Quaternion(); b.parent.getWorldQuaternion(pw);
      const bw = new THREE.Quaternion(); b.getWorldQuaternion(bw);
      const nw = delta.multiply(bw);
      b.quaternion.copy(pw.invert().multiply(nw));
    }
    b.updateMatrixWorld(true);
  }
  model.updateMatrixWorld(true);
  // Align the posed skin, excluding trailing accessories and attack effects.
  // Ikemen supplies airborne motion via the character state.
  if (CHARCFG?.groundBody) {
    const body = new THREE.Box3();
    model.traverseVisible(o => {
      if (o.isSkinnedMesh && !o.userData.isOutline) body.expandByObject(o, true);
    });
    if (!body.isEmpty()) {
      model.position.y -= body.min.y;
      model.updateMatrixWorld(true);
    }
  }
};

// project world point to 320x240 pixel coords
window.project = (v) => { camera.updateMatrixWorld(true); const p = v.clone().project(camera); return [(p.x + 1) / 2 * CFG.W, (1 - p.y) / 2 * CFG.H]; };
window.boneInfo = () => {
  const out = {};
  for (const k of boneOrder()) {
    const b = bones[k]; const wp = new THREE.Vector3(); b.getWorldPosition(wp);
    const wq = new THREE.Quaternion(); b.getWorldQuaternion(wq);
    const child = b.children.find(c => c.isBone);
    let dir = null; if (child) { const cp = new THREE.Vector3(); child.getWorldPosition(cp); dir = cp.sub(wp).normalize().toArray().map(v => +v.toFixed(2)); }
    out[k] = { parent: b.parent.isBone ? b.parent.name : null, worldPos: wp.toArray().map(v => +v.toFixed(3)), screen: window.project(wp).map(v => +v.toFixed(1)), boneDirToChild: dir, children: b.children.filter(c => c.isBone).map(c => c.name) };
  }
  return out;
};
window.boneScreen = (names) => { const r = {}; for (const n of names) { const v = new THREE.Vector3(); bones[n].getWorldPosition(v); r[n] = window.project(v); } return r; };
// skinned vertex bounds in screen space (accurate silhouette box)
window.meshBounds = () => {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const v = new THREE.Vector3();
  model.traverseVisible(o => { if (o.isMesh && !o.userData.isOutline && !HIDE.test(o.name)) {
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (o.isSkinnedMesh) o.applyBoneTransform(i, v); o.localToWorld(v); const [x, y] = window.project(v); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } } });
  return [x0, y0, x1, y1];
};
window.renderPNG = () => { drawScene(); return renderer.domElement.toDataURL('image/png'); };
window.setOutline = (t) => { CFG.outline = t; };
window.ready = true;
window.boneNames = () => Object.keys(bones);
window.boneScales = () => { const r = {}; for (const k in bones) r[k] = bones[k].scale.toArray().map(v => +v.toFixed(4)); return r; };

// ---- deterministic pixel readback (top-down RGBA), avoids PNG decode ----
window.renderRGBA = () => {
  drawScene();
  const gl = renderer.getContext();
  const w = renderer.domElement.width, h = renderer.domElement.height;
  const buf = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  let s = ''; for (let i = 0; i < out.length; i += 8192) s += String.fromCharCode.apply(null, out.subarray(i, i + 8192));
  return { w, h, b64: btoa(s) };
};
// posed bone data in screen pixels (320x240 frame) and world coords
window.posedBones = () => {
  const out = {};
  model.updateMatrixWorld(true);
  for (const k in bones) { const b = bones[k]; const v = new THREE.Vector3(); b.getWorldPosition(v); out[k] = { parent: b.parent && b.parent.isBone ? b.parent.name : null, world: v.toArray(), screen: window.project(v) }; }
  return out;
};
