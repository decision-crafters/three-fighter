import * as THREE from 'three';

export const STYLE_PRESETS = {
  guiltyGear: {
    label: 'Anime', animFps: 15, pixelFilter: false, outlineWidth: 1.5, rimLightStrength: 0.85,
    rimColor: 0xffaa33, halftoneStrength: 0, saturation: 1.15, contrast: 1, bloomStrength: 0.6,
    scanlines: 0, afterimages: 0, hitStop: 5,
  },
  streetFighter: {
    label: 'Arcade', animFps: 24, pixelFilter: true, outlineWidth: 1, rimLightStrength: 0,
    rimColor: 0, halftoneStrength: 0, saturation: 1.05, contrast: 1, bloomStrength: 0.15,
    scanlines: 0.25, afterimages: 0, hitStop: 4,
  },
  marvelVsCapcom: {
    label: 'Comic', animFps: 30, pixelFilter: false, outlineWidth: 2.5, rimLightStrength: 0.4,
    rimColor: 0x00e5ff, halftoneStrength: 0.45, saturation: 1.35, contrast: 1.18, bloomStrength: 0.45,
    scanlines: 0, afterimages: 4, hitStop: 3,
  },
};

export function applyPreset(name, material, texture, bloom, crt) {
  const p = STYLE_PRESETS[name];
  if (!p) throw new Error('Unknown preset: ' + name);
  const filter = p.pixelFilter ? THREE.NearestFilter : THREE.LinearFilter;
  if (texture.minFilter !== filter || texture.magFilter !== filter) {
    texture.minFilter = texture.magFilter = filter;
    texture.needsUpdate = true;
  }
  const u = material.uniforms;
  u.uOutlineWidth.value = p.outlineWidth;
  u.uRimStrength.value = p.rimLightStrength;
  u.uRimColor.value.setHex(p.rimColor);
  u.uHalftone.value = p.halftoneStrength;
  u.uSaturation.value = p.saturation;
  u.uContrast.value = p.contrast;
  bloom.enabled = p.bloomStrength > 0;
  bloom.strength = p.bloomStrength;
  crt.enabled = p.scanlines > 0;
  crt.uniforms.amount.value = p.scanlines;
  return p;
}
