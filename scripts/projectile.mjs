// A compact two-cel energy projectile. Keep the effect on a separate SFF
// group so its collision and lifetime continue independently of the caster.
import { encodeIndexedPng } from '../vendor/fightforge/png.ts';

export function projectileSprites(group, palette) {
  function closest(rgb) {
    const distance = c => c.reduce((sum, v, i) => sum + (rgb[i] - v) ** 2, 0);
    return palette.reduce((best, c, i) => i && distance(c) < distance(palette[best]) ? i : best, 1);
  }
  const [ink, blue, cyan, light] = [[12, 15, 54], [23, 78, 255], [63, 242, 255], [244, 255, 255]].map(closest);
  const w = 68, h = 42, axisX = 46, axisY = 21;
  return [0, 1].map(image => {
    const pixels = new Uint8Array(w * h);
    for (let row = 0; row < h; row++) for (let col = 0; col < w; col++) {
      const x = col - axisX, y = row - axisY;
      const radius = Math.hypot(x, y) + 1.6 * Math.sin(7 * Math.atan2(y, x) + image * Math.PI);
      const tail = Math.abs(y) + Math.max(0, -x) * 0.48 + 4 * Math.sin(y * 0.83 + image * Math.PI);
      const d = x < 0 ? Math.min(radius, tail) : radius;
      pixels[row*w + col] = d < 7 ? light : d < 11 ? cyan : d < 16 ? blue : d < 18 ? ink : 0;
    }
    return { group, image, axisX, axisY, w, h, png: encodeIndexedPng(w, h, pixels, palette), pal: 0 };
  });
}

export function projectileAir(group) {
  return [
    `[Begin Action ${group}]`,
    'Clsn1Default: 1', ' Clsn1[0] = -13,-13,13,13',
    'Clsn2Default: 1', ' Clsn2[0] = -13,-13,13,13',
    `${group},0, 0,0, 3`, `${group},1, 0,0, 3`, '', '',
  ].join('\n');
}

export function projectileState(action, mv, group, scale) {
  const { tick, speed, damage } = mv.projectile;
  const [x, y] = mv.frames[tick].bones.handl.map(v => Math.round(v * scale));
  return [
    `[State ${action}, release]`, 'type = Projectile', `trigger1 = Time = ${tick}`, 'persistent = 0',
    `projID = ${group}`, `projanim = ${group}`, 'projhitanim = -1', 'projremanim = -1',
    'projremove = 1', 'projremovetime = 90', 'projhits = 1', 'projpriority = 1',
    `projscale = ${scale},${scale}`, `offset = ${x},${y}`, `velocity = ${speed},0`,
    'attr = S, SP', 'hitflag = MAF', 'guardflag = MA', `damage = ${damage},0`,
    'animtype = Medium', 'pausetime = 0,8', 'sparkno = 2', 'hitsound = -1', 'guardsound = -1',
    'ground.type = High', 'ground.slidetime = 12', 'ground.hittime = 15',
    'ground.velocity = -6', 'air.velocity = -4,-5', '',
    `[State ${action}, recovery]`, 'type = ChangeState', `trigger1 = Time >= ${mv.frames.length}`,
    'value = 0', 'ctrl = 1', '',
  ];
}
