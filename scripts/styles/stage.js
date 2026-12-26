import * as THREE from 'three';

// One fixed background for comparing styles. Draw it once, outside the animation loop.
export function temple() {
  const canvas = document.createElement('canvas');
  canvas.width = 960; canvas.height = 540;
  const c = canvas.getContext('2d');
  const gradient = (y, h, colors) => {
    const g = c.createLinearGradient(0, y, 0, h);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  };
  const rect = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  function shape(color, ...xy) {
    c.beginPath(); c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i += 2) c.lineTo(xy[i], xy[i + 1]);
    c.closePath(); c.fillStyle = color; c.fill();
  }
  rect(0, 0, 960, 540, gradient(0, 450, ['#11172e','#444379','#c66f71','#ffa74b']));
  for (let i = 1; i <= 80; i++) {
    const x = ((i * 439) % 947), y = (i * i * 53) % 230;
    rect(x, y, 1.6, 1.6, '#ffe4b777');
    if (i % 8 === 0) { rect(x - 3,y,7,1,'#fff0b388'); rect(x,y - 3,1,7,'#fff0b388'); }
  }
  const sun = c.createRadialGradient(480,252,176,480,252,330);
  sun.addColorStop(0,'#ffc05845'); sun.addColorStop(1,'#ff995500');
  rect(0,0,960,456,sun);
  for (const r of [196,203,216]) {
    c.beginPath(); c.arc(480,252,r,0,Math.PI * 2);
    c.strokeStyle = r === 216 ? '#ffc27b44' : '#ffc27bbb'; c.stroke();
  }
  c.beginPath(); c.arc(480,252,181,0,Math.PI * 2);
  c.fillStyle = gradient(70,420,['#ffedac','#f8ae5f','#e46955']); c.fill();
  for (let y = 277; y < 420; y += 13) rect(0,y,960,1 + (y-277)/26,'#4d355333');
  function pyramid(x,y,w,color,shade) {
    shape(color,x-w,442,x,y,x+w,442);
    shape(shade,x,y,x+w,442,x+0.32*w,442);
  }
  pyramid(776,216,226,'#83516b','#49365e');
  pyramid(240,274,211,'#915168','#503564');
  pyramid(95,244,242,'#613c5c','#372e56');
  pyramid(624,337,200,'#643654','#3f2f51');
  for (const side of [1,-1]) {
    c.save(); if (side < 0) { c.translate(960,0); c.scale(-1,1); }
    for (let x = 0; x < 460; x += 17) {
      const h = 23 + Math.floor(15 * Math.sin(x * 0.9) + (x % 39));
      rect(x,430-h,18,h,'#2d284c');
      if (x%3 === 0) rect(x+4,437-h,3,5,'#cc865a');
    }
    for (const [x,y,w] of [[185,301,15],[139,262,21],[66,158,44]]) {
      const color = '#241e40';
      shape(color,x-w,436,x-0.65*w,y+18,x,y-8,x+0.65*w,y+18,x+w,436);
      shape('#d89c64',x-w*0.65,y+18,x,y-8,x+w*0.65,y+18);
      rect(x-w*0.63,y+24,w*1.26,2,'#ce8765');
      rect(x-1,y+39,2,84,'#9c635988');
      for (let j = 0; j < 3; j++) {
        const cy = y+52+j*24;
        shape('#ba795d',x-4,cy,x,cy-7,x+4,cy,x,cy+7);
      }
    }
    c.restore();
  }
  rect(0,425,960,115,gradient(425,540,['#393150','#13182f']));
  rect(0,425,960,3,'#ea9b62');
  for (let x=-1200; x<2200; x+=120) shape('#15142c',480+(x-480)*0.34,429,x,540,x+3,540);
  for (const y of [437,455,482,526]) {rect(0,y,960,2,'#14162c');rect(0,y+2,960,1,'#74546c');}
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function floorShadow() {
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(1, 48),
    new THREE.MeshBasicMaterial({color:0x090921,transparent:true,opacity:0.73,depthWrite:false}));
  shadow.renderOrder = -1;
  return shadow;
}
