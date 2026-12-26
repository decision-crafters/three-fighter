// vPixel and vRect use top-left atlas coordinates, in source pixels.
uniform sampler2D uAtlas;
uniform vec2 uSize;
uniform float uOutlineWidth, uRimStrength, uHalftone, uSaturation, uContrast;
uniform vec3 uRimColor;
varying vec2 vPixel;
varying vec4 vRect;
varying float vGhost;

vec4 sprite(vec2 delta) {
  vec2 p = clamp(vPixel + delta, vec2(0.5), vRect.zw - 0.5);
  return texture2D(uAtlas, (vRect.xy + p) / uSize);
}

void main() {
  vec4 texel = sprite(vec2(0.0));
  float coverage = smoothstep(0.25, 0.75, texel.a);
  if (vGhost > 0.0) {
    if (coverage == 0.0) discard;
    gl_FragColor = vec4(mix(vec3(0.10,0.06,0.95), vec3(0.02,0.95,1.0), vGhost), coverage * vGhost * 0.54);
    return;
  }

  float outer = 0.0;
  vec2 outward = vec2(0.0);
  for (int i = 0; i < 8; ++i) {
    float angle = float(i) * 0.78539816;
    vec2 dir = vec2(cos(angle), sin(angle));
    float a = sprite(dir * uOutlineWidth).a;
    outer = max(outer, a);
    outward -= dir * sprite(dir * 2.4).a;
  }
  float alpha = max(coverage, smoothstep(0.22, 0.72, outer));
  if (alpha <= 0.0) discard;

  // Sample in display space. Return linear light for compositing and bloom.
  vec3 base = clamp(texel.rgb / max(texel.a, 0.001), 0.0, 1.0);
  if (vGhost < 0.0) base = base.bgr;
  float luma = dot(base, vec3(0.299, 0.587, 0.114));
  vec3 color = mix(vec3(luma), base, uSaturation);
  color = clamp((color - 0.5) * uContrast + 0.5, 0.0, 1.0);
  vec2 grid = mat2(0.866, -0.5, 0.5, 0.866) * gl_FragCoord.xy / 5.0;
  float dots = 1.0 - smoothstep(0.21, 0.34, length(fract(grid) - 0.5));
  color *= 1.0 - dots * uHalftone * (1.0 - smoothstep(0.22, 0.68, luma));

  float rim = smoothstep(0.35, 1.95, dot(outward, vec2(-0.6, -0.8)));
  vec3 lit = mix(pow(color, vec3(2.2)), uRimColor, rim * uRimStrength);
  // Only cyan jewels and hot orange accents enter the HDR bloom range.
  float cyan = step(0.7, base.g) * step(0.77, base.b) * step(base.r, 0.45);
  float fire = step(0.96, base.r) * step(0.34, base.g) * step(base.g, 0.50) * step(base.b, 0.19);
  lit += cyan * vec3(0.0, 1.05, 1.25) + fire * vec3(1.9, 0.76, 0.05);
  gl_FragColor = vec4(mix(vec3(0.002, 0.002, 0.009), lit, coverage), alpha);
}
