import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import fragmentShader from './sprite.glsl';
import { STYLE_PRESETS, applyPreset } from './presets.js';
import { temple, floorShadow } from './stage.js';

const data = window.spriteData;
const el = id => document.getElementById(id);
const names = Object.keys(STYLE_PRESETS);
const clean = s => s.replaceAll('_', ' ').replace(/\b\w/g, c => c.toUpperCase());
const canvas = document.querySelector('canvas');
const width = 960, height = 540, floor = 72;
const idle = data.moves.find(m => m.group === 0) || data.moves[0];

async function start() {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: false, preserveDrawingBuffer: true});
  renderer.setSize(width, height, false);
  if (Math.max(data.width, data.height) > renderer.capabilities.maxTextureSize) throw new Error('Atlas too large for this GPU.');
  const texture = await new THREE.TextureLoader().loadAsync(data.url);
  texture.flipY = false;
  texture.generateMipmaps = false;
  const scene = new THREE.Scene();
  scene.background = temple();
  const camera = new THREE.OrthographicCamera(0, width, height, 0, 0.1, 20);
  camera.position.z = 10;

  const shadow = floorShadow(), targetShadow = floorShadow();
  scene.add(shadow, targetShadow);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: {
      uAtlas: {value: texture}, uSize: {value: new THREE.Vector2(data.width, data.height)},
      uRimColor: {value: new THREE.Color()}, uOutlineWidth: {value: 0}, uRimStrength: {value: 0},
      uHalftone: {value: 0}, uSaturation: {value: 1}, uContrast: {value: 1},
    },
    vertexShader: `
      attribute vec4 atlasRect;
      attribute float ghost;
      varying vec4 vRect;
      varying vec2 vPixel;
      varying float vGhost;
      void main() {
        vRect = atlasRect;
        vPixel = vec2(uv.x, 1.0-uv.y) * atlasRect.zw;
        vGhost = ghost;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader,
  });
  // One draw for the sparring partner, up to four ghosts, the fighter and a projectile.
  const capacity = 7;
  const plane = new THREE.PlaneGeometry();
  const rects = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
  const ghosts = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1);
  plane.setAttribute('atlasRect', rects);
  plane.setAttribute('ghost', ghosts);
  const actors = new THREE.InstancedMesh(plane, material, capacity);
  actors.frustumCulled = false;
  scene.add(actors);
  const composer = new EffectComposer(renderer);
  const bloom = new UnrealBloomPass(new THREE.Vector2(width,height), 0, 0.28, 1.03);
  const crt = new ShaderPass({
    uniforms: { tDiffuse: {value: null}, amount: {value: 0} },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float amount; varying vec2 vUv;
      void main() {
        vec4 src=texture2D(tDiffuse,vUv);
        src.rgb*=1.0-amount*mod(floor(gl_FragCoord.y),2.0);
        gl_FragColor=src;
      }`,
  });
  for (const pass of [new RenderPass(scene,camera), bloom, crt, new OutputPass()]) composer.addPass(pass);

  let preset, move, tick = 0, cursor = 0, playing = false, pauseLeft = 0, rest = 0;
  const transform = new THREE.Matrix4();
  function place(frame, x, y, ghost = 0, facing = 1) {
    const [, , w, h] = frame.rect;
    const i = actors.count++;
    rects.setXYZW(i, ...frame.rect);
    ghosts.setX(i, ghost);
    if (preset.pixelFilter) { x = Math.round(x); y = Math.round(y); }
    transform.makeScale(facing * w * 2, h * 2, 1);
    transform.setPosition(x + facing * (w - 2 * frame.axis[0]), y + 2 * frame.axis[1] - h, 0);
    actors.setMatrixAt(i, transform);
  }

  function motion(t) {
    const [begin, end] = move.active ?? [0, 0];
    let forward = 0, lift = 0;
    if (move.active) {
      const recovery = Math.max(0, (move.frames.length - 1 - t) / Math.max(1, move.frames.length - 1 - end));
      forward = 76 * Math.min(1, t / Math.max(1, begin), recovery);
    }
    if (move.launch) {
      const { tick: launch = 5, y = -8, gravity = 0.7 } = move.launch;
      const dt = Math.max(0, t - launch);
      // Fit the jump to the preview stage. Actual flight is driven by CNS.
      const peak = Math.max(0.01, y * y / (2 * gravity));
      lift = Math.max(0, -y * dt - gravity * dt * dt / 2) / peak * 62;
      lift *= Math.min(1, (move.frames.length - 1 - t) / 5);
    }
    return { forward, lift };
  }

  function draw() {
    const spar = el('spar').checked;
    const origin = spar ? 325 : 484;
    const {forward, lift} = motion(tick);
    const shake = pauseLeft ? (pauseLeft % 2 ? -3 : 3) : 0;
    const x = origin + forward + shake;
    actors.count = 0;
    targetShadow.visible = spar;
    targetShadow.position.set(555 + shake, floor, 0);
    targetShadow.scale.set(122, 16, 1);
    shadow.position.set(preset.pixelFilter ? Math.round(x) : x, floor, 0);
    shadow.scale.set(126 - lift * 0.4, 17 - lift * 0.07, 1);
    if (spar) place(idle.frames[tick % idle.frames.length], 555 + shake, floor, -1, -1);

    const trail = (move.active && tick > 0 && tick <= move.active[1] + 4) || /dash/i.test(move.name);
    if (trail) {
      for (let i = preset.afterimages; i >= 1; i--) {
        const t = Math.max(0, tick - i);
        const prev = motion(t);
        place(move.frames[t], origin + prev.forward - 15 * i, floor + prev.lift, 1 - i * 0.17);
      }
    }
    place(move.frames[tick], x, floor + lift);
    const shot = move.projectile;
    if (shot && tick >= shot.tick) {
      const age = tick - shot.tick;
      const frame = data.effects[Math.floor(age / 3) % data.effects.length];
      place(frame, origin + 2 * (shot.origin[0] + age * shot.speed), floor - 2 * shot.origin[1]);
    }
    rects.needsUpdate = ghosts.needsUpdate = actors.instanceMatrix.needsUpdate = true;
    composer.render();
    el('tick').value = tick;
    el('counter').textContent = pauseLeft ? 'Impact' : preset.animFps + ' fps';
    el('phase').textContent = (move.frames[tick].phase || 'pose') + ' · ' + (tick+1) + '/' + move.frames.length;
  }

  function setStyle(name) {
    preset = applyPreset(name, material, texture, bloom, crt);
    for (const button of el('styles').children) button.setAttribute('aria-pressed', String(button.dataset.name === name));
    el('effect').textContent = {
      guiltyGear: 'Gold rim  /  bloom', streetFighter: 'Pixel snap  /  CRT', marvelVsCapcom: 'Halftone  /  trails',
    }[name];
    draw();
  }
  function chooseMove() {
    move = data.moves[+el('move').value];
    el('tick').max = move.frames.length - 1;
    cursor = tick = playing ? 0 : (move.active?.[0] ?? move.projectile?.tick ?? 0);
    elapsed = pauseLeft = rest = 0;
    draw();
  }
  function play(value) {
    playing = value;
    el('play').textContent = value ? 'Pause' : 'Play';
    if (!value) { cursor = tick; elapsed = pauseLeft = 0; draw(); }
  }
  function seek(t) {
    tick = (t + move.frames.length) % move.frames.length;
    rest = 0;
    play(false);
  }
  function advance() {
    if (pauseLeft > 0) { pauseLeft--; return; }
    if (rest > 0) { rest--; return; }
    cursor++;
    if (cursor >= move.frames.length) {
      cursor = 0;
      if (!move.loop) rest = 24;
    }
    // A preview has no collision engine. Assume contact on the first active tick.
    if (el('impact').checked && cursor === move.active?.[0]) pauseLeft = preset.hitStop;
  }
  let previous = 0, elapsed = 0;
  function step(now) {
    const delta = Math.min(100, now - previous);
    previous = now;
    if (playing) {
      elapsed += delta * Number(el('speed').value) * 0.06;
      let dirty = false;
      // Keep the displayed pose stable between cadence boundaries, even on preset changes.
      const cadence = t => Math.floor(t * preset.animFps / 60);
      while (elapsed >= 1) {
        const old = cursor, wasFrozen = pauseLeft;
        advance();
        elapsed--;
        if (wasFrozen || pauseLeft || cadence(cursor) !== cadence(old) ||
            (cursor === 0 && old !== 0) || cursor === move.active?.[0] || cursor === move.projectile?.tick) {
          tick = cursor;
          dirty = true;
        }
        // Always present the contact frame at least once, including on slow hardware.
        if (pauseLeft && !wasFrozen) { elapsed = 0; break; }
      }
      if (dirty) draw();
    }
    requestAnimationFrame(step);
  }

  el('title').textContent = data.name;
  el('note').textContent = 'Preview only · Impact is simulated at the first active tick.';
  for (const name of names) {
    const button = document.createElement('button');
    button.dataset.name = name;
    button.textContent = STYLE_PRESETS[name].label;
    button.onclick = () => setStyle(name);
    el('styles').append(button);
  }
  data.moves.forEach((m, index) => el('move').add(new Option(clean(m.name), index)));
  el('move').selectedIndex = Math.max(0, data.moves.findIndex(m => m.active && !m.launch));
  move = data.moves[el('move').selectedIndex];
  cursor = tick = move.active?.[0] ?? move.projectile?.tick ?? 0;
  el('tick').max = move.frames.length - 1;
  setStyle(data.style ?? names[0]);
  el('move').onchange = chooseMove;
  el('play').onclick = () => play(!playing);
  el('tick').oninput = () => seek(+el('tick').value);
  el('prev').onclick = () => seek(tick - 1);
  el('next').onclick = () => seek(tick + 1);
  el('spar').onchange = draw;
  el('impact').onchange = () => { pauseLeft = 0; draw(); };
  el('save').onclick = () => {
    const a = document.createElement('a');
    a.download = [data.name, preset.label, move.name, tick].join('-') + '.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
  };
  window.addEventListener('keydown', e => {
    if (e.target.matches('select,input') || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ') { e.preventDefault(); play(!playing); }
    else if (e.key === 'ArrowLeft') seek(tick-1);
    else if (e.key === 'ArrowRight') seek(tick+1);
    else if (['1','2','3'].includes(e.key)) setStyle(names[+e.key - 1]);
  });
  play(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  requestAnimationFrame(step);
}
start().catch(error => {
  el('message').textContent = 'The preview requires WebGL 2. ' + error.message;
  console.error(error);
});
