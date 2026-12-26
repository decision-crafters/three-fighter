# Character config: rigs, looks, extra bone chains and accessories

A character JSON (`--character path/to/character.json`) describes everything about a fighter's look that is not a move:
which model to load, shading, the pixel-art post-process, body shaping, extra bone chains and rigid accessories.
Without `--character`, the skill renders the default rig, KayKit "Traveler", with the v1 toon look.

Full example: `examples/bennu/character.json` (Bennu on the Quaternius human).

## Top-level fields

| Field | Meaning |
|---|---|
| `model` | GLB path, relative to the character file. Two rigs ship in `assets/`: `Traveler.glb` (KayKit, CC0) and `quat_animated_human.glb` (Quaternius Animated Human, CC0, adult proportions). |
| `boneMap` | Optional extra bone renames, `{ "SourceName": "canonical" }`. Common names (Mixamo-style `LeftArm`, Quaternius `UpperArm.L`, ...) are mapped to `upperarm.l` etc. automatically. Dots are ignored in move JSON. |
| `fit` | `"all"` (default): fit the whole silhouette, accessories included. `"body"`: fit the bare body, so tall accessories do not shrink the fighter (check the crest stays in frame). |
| `camera` | `{ "targetHeight": 216, "axisX": 148, "groundY": 232 }`. `targetHeight` is the fitted height in pixels of the 320x240 frame. |
| `shading` | See below. |
| `style` | Optional Style Lab preset ID. Choose `marvelVsCapcom` (Comic, Bennu's default), `guiltyGear` (Anime) or `streetFighter` (Arcade). Comic also applies ink, halftone, palette and rim effects when packing, plus native attack afterimages. Other presets and omitted values keep the original export. The viewer defaults to Anime when omitted. |
| `pixel` | Pixel-art post-process, see below. |
| `body` | Body shaping, see below. |
| `chains` | Extra bone chains (wings, tails, crests), see below. |
| `parts` | Rigid accessories attached to a bone (heads, armour, beaks). |
| `sleeves` | Cylinders stretched between two bones (bracers, greaves). |
| `fx` | Named groups of parts that appear only on keys whose `"fx"` names them (fire trails). |

## Coordinates and units

Everything is placed in **character space**: `+X` = the character's left, `+Y` = up, `+Z` = forward (screen right).
Positions, offsets and sizes are **fractions of the model's rest height**, so the same config works on rigs of different sizes.
Rotations of parts are `[rx, ry, rz]` in **degrees**.

## Shading

```json
"shading": { "preset": "cel" }
```

- `"toon"` (default without a character): one key light, 3 bands `[70, 150, 255]`. This is the v1 look.
- `"cel"`: 3 bands `[52, 152, 255]` (deep shadow / mid / highlight), warm key light, orange rim light from behind and a dim purple fill.
- Override any part: `"bands": [40, 140, 255]`, `"key": { "intensity": 2.0 }`, `"rim": { "color": "#ffaa38", "intensity": 1.2, "pos": [0.45, 1.35, -1.25] }`, `"fill": { "color": "#3a2848", "intensity": 0.3 }`. Set `"rim": null` to turn the rim off.
- `--shading cel|toon|anime` on the command line overrides the preset.

## Pixel-art post-process

```json
"pixel": { "mode": "arcade", "grid": 2, "outline": true, "ink": "#0c0814", "colors": 24, "palette": ["#0c0814", "#c42828"] }
```

| Setting | Default | Meaning |
|---|---|---|
| `mode` | `"off"` | `"arcade"` turns the post-process on. `--pixel arcade` or `--pixel off` overrides it. |
| `grid` | 2 | Size of one art pixel in 320x240 pixels. 2 = a 160x120 art grid, doubled with nearest-neighbour. |
| `alpha` | 0.5 | Hard alpha threshold: a grid cell is opaque when at least this share of its samples is covered. No anti-aliased halo. |
| `outline` | true | Add a 1 art-pixel ink outline around the silhouette on the art grid. |
| `ink` | `#0c0814` | Outline colour. |
| `palette` | none | Fixed palette (hex strings). Without it, a palette is built from the rendered frames (median cut). |
| `colors` | 24 | Palette size when no fixed palette is given. |

Steps: downsample to the art grid, hard alpha, quantize to the palette, ink outline, nearest upscale to 320x240.
The result is indexed, deterministic, and packed like any other render.

## Body shaping

```json
"body": {
  "collapseHead": { "bones": "^head$", "factor": 0.12 },
  "thicken": { "upperarm": 1.45, "^chest$": [1.34, 1.0, 1.28] },
  "defaultColor": "#b81e28",
  "colors": [ { "bones": "lowerleg", "below": 0.16, "color": "#f0b429" }, { "bones": "hand", "color": "#f0b429" } ]
}
```

- `thicken`: radial scale of the vertices owned by matching bones, around that bone, in bind space. A number scales all axes; `[x, y, z]` scales per axis. Use it for a heavier fighting-game build. Bones keep their own scale.
- `collapseHead`: shrinks the vertices of the human head toward the head joint **in the geometry**, so a different head (bird, helmet) can be attached. The head bone keeps scale 1, so accessories on it are not shrunk. Do not use `head.scale = 0.001`: it shrinks everything attached to the head.
- `colors`: vertex colours by dominant bone (regex, first match wins). `below`/`above` are fractions of body height.

## Extra bone chains

A chain adds real child bones, parent-first, each offset from the previous bone. Chain bones are posed from move JSON like any other bone, and they can have `delay` for follow-through.

```json
"chains": [
  { "parent": "chest", "bones": [
    { "name": "wingl_shoulder", "offset": [0.075, 0.065, -0.095], "parts": [ { "shape": "feather", "length": 0.22, "width": 0.078, "color": "#b81e28", "rot": [122, 90, 8] } ] },
    { "name": "wingl_mid",      "offset": [0.075, 0.045, -0.130] },
    { "name": "wingl_tip",      "offset": [0.055, -0.075, -0.135] }
  ] },
  { "parent": "hips", "bones": [
    { "name": "tail_base", "offset": [0, -0.02, -0.09] },
    { "name": "tail_tip",  "offset": [0, -0.10, -0.15] }
  ] }
]
```

- `offset` is from the parent bone, in character space.
- Chain bones are created with their axes aligned to character space, so rotating a wing bone uses the same directions as the body: `rx` swings it.
- Parts listed on a chain bone are attached to that bone and move with it.
- Give the tip of a chain a `delay` of 1-2 ticks so it trails the base.

Check chains with the rig debug sheet: `node scripts/rig_debug.mjs --moves "moves/*.json" --character character.json --out out`.
Chain bones are drawn gold. Look at the extreme poses: a wing should stay attached to the chest and a tail to the hips.

## Accessories (parts)

```json
"parts": [
  { "attach": "head", "shape": "sphere", "radius": 0.082, "color": "#f0b429", "pos": [0, 0.045, 0.006], "scale": [0.98, 1.02, 1.18] },
  { "attach": "head", "shape": "cone", "radius": 0.038, "length": 0.19, "color": "#f6c438", "pos": [0, 0.04, 0.064], "rot": [-102, 0, 0] },
  { "attach": "chest", "shape": "box", "size": [0.19, 0.075, 0.11], "color": "#9e6614", "pos": [0, 0.02, 0.045] }
]
```

Shapes: `sphere` (`radius`), `box` (`size`), `cylinder` (`radiusTop`, `radiusBottom`, `length`), `cone` (`radius`, `length`, base at the origin), `feather` (`length`, `width`, grows along +Y from its base).
Optional: `pos`, `rot` (degrees), `scale`, `outline` (false = no outline), `emissive` (hex).

Sleeves: `{ "from": "lowerarm.r", "to": "hand.r", "radiusTop": 0.046, "radiusBottom": 0.038, "color": "#f0b429", "start": 0.22, "end": 0.9 }`.

## Effects

```json
"fx": { "rise": [ { "attach": "hips", "shape": "feather", "length": 0.36, "width": 0.09, "color": "#ff9e24", "emissive": "#773300", "rot": [180, 90, 0] } ] }
```

A key in a move can switch one effect on: `{ "tick": 6, "fx": "rise", "bones": { ... } }`. The effect stays on until a later key sets a different `fx` or `null`.
`"attachAll": "^wing.*_tip$"` attaches the effect to every matching bone.

## Side-view art and game scale

See the [character art guide](../docs/character-art.md) for the visual checks and sources. These controls are optional.

| Field | Meaning |
|---|---|
| `ikemen.scale` | Positive uniform CNS xscale and yscale, default 1. The sprite and AIR box coordinates remain in render pixels. |
| `ikemen.portrait` | Optional [horizontal offset, vertical offset, square size] in render pixels from the idle head joint. Generates the 25 × 25 portrait at SFF 9000,0. Positive Y points down. |
| `hurtbox.headHeight` | Distance in render pixels above the projected head joint for the upper hurtbox. Keeps high wings and raised fists from enlarging it. |
| `shape: "plume"` | Curved 3D feather running down −Y. Set positive `length`, `width`, signed `bend` towards −Z and optional `colors` array from root to tip. Use `unlit: true` for painted colors. |
| `groundBody` | Move the posed skin's lowest point to ground each tick. Excludes rigid accessories. Use when Ikemen controls jumps. Leave off for baked vertical travel. |
| `hurtbox.torsoHalfWidth` | Horizontal padding in render pixels around the head, chest and hip centers. Use for wide wings or trails. Otherwise estimated from visible width. |
| `body.collapse` | Array of rules such as `{"bones":"^handl$|^LeftHand","anchor":"handl","factor":0.12}`. Shrinks skin toward a bind-pose bone before fitting replacement geometry. The first matching rule wins. Existing collapseHead takes priority. |
| `shape: "profile"` | Extrude a simple polygon of three or more `points` in [forward, up] pairs toward the camera along −X. The back starts at the part origin and `depth` defaults to 0.005. Uses the same units as other parts. |
| `unlit` | Use a flat base color for a part. For stacked markings set outline to false and place each layer slightly closer to the camera. |

One example of a gold fin attached to the head is shown below.

```json
{"attach":"head","shape":"profile","points":[[-0.14,0.14],[0,0.08],[0,0.04]],"depth":0.01,"color":"#ffce32","unlit":true,"outline":false}
```

## Anime lighting

Use `"shading": {"preset":"anime"}` to combine hard lighting bands, screen-space ink and a warm directional Fresnel highlight. `--shading toon|cel|anime` temporarily replaces the character preset. The two original presets keep their mesh outlines. For the anime preset the renderer uses Three.js OutlineEffect instead. Parts marked `outline: false` skip that pass. The optional pixel outline still fills uninked outer edges after palette fitting.

```json
{
  "shading": {
    "preset": "anime",
    "bands": [60, 140, 255],
    "ink": {"thickness": 0.006, "color": "#100d26"},
    "fresnel": {"color": "#ffbe47", "strength": 0.95}
  }
}
```

The rim applies to lit toon surfaces. Use `"fresnel": null` to disable it, or try a cyan color with a matching palette entry. Each band is a byte sampled with nearest filtering. The renderer uses a single directional key, a white ambient fill and no tone mapping for this preset. The ink thickness is in clip space. Start near 0.003 for larger output or 0.006 for Bennu's 320 × 240 frame. Judge lines at the final game scale.
