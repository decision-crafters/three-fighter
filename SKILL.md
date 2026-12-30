---
name: three-fighter
description: Render a 2D fighting-game character for Ikemen GO from a CC0 rigged 3D model with headless three.js (side camera, toon or cel shading, outline, optional pixel-art post-process), add data-defined bone chains and accessories (wings, tails, crests), use design sheets to guide modeling and animate it from move JSON keyframes, compute hitboxes from projected bones, pack an Ikemen character with original character files and benchmark it against Kung Fu Man using Character Engine.
---

# Three-fighter: make a 3D-rendered fighter move

**Work in a copy. Never edit this skill folder.** Copy the skill to a working directory (for example `cp -r three-fighter ../my-fighter`) and run every command, and write every move or character file, inside the copy. Change the skill itself only when you mean to improve the skill.

For a new design or redesign, start with character art. For a move on an existing fighter, reuse its design and begin with pose references.
You are the animator: you write each move as a JSON keyframe file, render it, look at the result, and revise.

## First opponent for every new fighter

Default to **stock Kung Fu Man (`kfm`) first** for IKEMEN GO gameplay, including new bosses, variants and roster members. Test one fighter at a time. Solo artwork and motion review can come first.

1. Run a static [FightCheck scan](https://github.com/open-fighter-labs/fightcheck) and inspect the 63 required sprite IDs, including the 11 throw IDs. Resolve missing poses and check anchors.
2. With Kung Fu Man as P1 and the challenger as P2, check guard, damage, throw action 820, landing and return to control at center and near the edge.
3. Run one clean CPU round with the challenger as P1 against Kung Fu Man. Use level 8 on both sides, Training Room and 99 seconds. Review it separately.
4. Run ten fresh level-8 rounds with five starts per side. Keep losses and draws. No minimum wins. Review missing observations and warnings before moving to roster matchups. Certification is optional.

If the creator explicitly requests another opponent for an early visual review, label it **preview only**. Leave untested checks pending. If stock KFM or IKEMEN GO is unavailable, report the gap without substituting another fighter. Keep KFM out of exported packs and story casts. Browser matches cannot satisfy desktop checks.

## Qualify playable exports

Save one [combat profile](examples/bennu/benchmark.json) per character and preserve its intended low, medium or high combos and power-ups. Use off for no power mechanic. Map actual CNS state numbers. Keep that profile with returning characters. The screenshot example below is preview only. Use the shared `smoke` command for a completed first CPU round and `run` for the independent series. For a release, follow the [shared benchmark](README.md#shared-fighter-benchmark). Check all 63 required sprite IDs and visually test Kung Fu Man’s throw. Run ten CPU level-8 fights with five starts on each side through Character Engine. Review the footage, guard, recovery and signature behavior. Report gaps, preserve the evidence outside Git and pause after each requested fighter.

## When to use this

- Someone asks for a fighter, a move, or sprites for Ikemen GO / MUGEN made from a 3D model.
- You need an idle loop plus attacks (punch, uppercut, kick) as indexed PNG sprites packed into an Ikemen character.
- You need a fighter with extra moving parts: wings, a tail, a crest, a different head, armour.

## Setup (once)

```bash
cp -r three-fighter ../my-fighter && cd ../my-fighter   # work in a copy, never in the skill folder
[ -d node_modules/three ] && [ -d node_modules/esbuild ] || npm install
```

All paths in this file are relative to the working copy. If a relative path fails, look for `SKILL.md` under your working directory.

Needs Node.js 22+, Python 3 with Pillow (for contact sheets and the rig debug sheet), and Chrome/Chromium (default `/usr/bin/google-chrome`, or set `CHROME_PATH`).

## Design the fighter before building the rig

1. **Keep a baseline for redesigns.** Save the current sprites, character package and an in-game capture before changing the model. Record the engine version, stage, opponent and move.
2. **Use existing artwork or create an original design sheet.** Include [front, side and back views](docs/art/bennu/model-turnaround.png) at matching heights, the palette, costume attachments and any asymmetry. For airborne accessories, indicate how they fold in guard.
3. **Plan [combat poses](docs/art/bennu/combat-poses.png)** from the right-facing game camera. Show guard, horizontal contact and an airborne attack. Mark the planted foot, striking hand and wing direction. Keep the fist clear of the face.
4. **Build and compare a few poses in Three.js.** Use the artwork for proportions, silhouette and colors. Build skinned geometry and bone attachments. Check the rig overlay for floating parts. If a pose changes striking hands, change `hit_bones` and any attached effects together.
5. **Check at game size.** Run `python3 scripts/readability.py out` on the render directory. Review color, grayscale and silhouette alongside the artwork. Check foot contact, HUD clearance and attack reach in Ikemen GO. For comparisons, keep the match setup fixed and show matching move phases. Report remaining differences.

See the [art guide](docs/character-art.md) for review criteria and sources. A visual design change is only verified after checking the export in a match.

## Renderer smoke test

```bash
mkdir -p moves && cp examples/idle.json examples/uppercut.json moves/
node scripts/render.mjs --moves "moves/*.json" --out out
```

This renders the default rig, KayKit "Traveler" (a chibi knight), with the toon look.

Look at `out/keys_<group>_<name>.png` first: a full-size strip of the key poses and active frames.
Then `out/contact_sheet.png`, where every tick is drawn on its 320x240 frame, aligned on the axis at the feet.
KEY marks a keyframe, blue boxes are hurtboxes (Clsn2), red boxes are hitboxes (Clsn1).
The individual sprites in `out/frames/` are cropped and small; judge poses on the strips, not on single sprites.
If you render revisions into other folders (`out_rev1`, ...), re-render the final moves into `out` before packing, because pack reads `out`.
`out/preview_<group>_<name>.gif` plays each move at 60 ticks/s.

Then pack it into a COPY of an Ikemen GO install (never the original install):

```bash
node scripts/pack.mjs --render out --ikemen /path/to/ikemen_copy --name threef
node scripts/check.mjs --render out --moves "moves/*.json" --char /path/to/ikemen_copy/chars/threef
```

Run the copy headless:

```bash
cd /path/to/ikemen_copy && xvfb-run -a -s "-screen 0 1152x672x24" ./Ikemen_GO -p1 threef -p2 kfm -s stages/stage0.def -rounds 1 -p1.ai 8 -p2.ai 8
```

Capture an in-game screenshot (the Xvfb started by `xvfb-run` needs its auth file, so grab inside the same `xvfb-run`):

```bash
cd /path/to/ikemen_copy && xvfb-run -a -s "-screen 0 1152x672x24" bash -c './Ikemen_GO -p1 threef -p2 kfm -s stages/stage0.def -rounds 1 -p1.ai 8 -p2.ai 8 > /tmp/ikemen.log 2>&1 & pid=$!; sleep 14; ffmpeg -y -loglevel error -f x11grab -video_size 1152x672 -i "$DISPLAY" -frames:v 1 -update 1 /tmp/ingame.png; kill $pid'
```

To see the attack land, record a clip instead of one frame: replace `-frames:v 1 -update 1 /tmp/ingame.png` with `-framerate 30 -t 30 /tmp/clip.mp4`, and use a longer sleep.

The rendered idle becomes action 0. Every other rendered move becomes the action with its own group number (or the actions in its `"action"` field); a group 20 walk becomes actions 20 and 21. Attacks (actions 200-299, and 3000+ if they have `active` ticks) are bound to the buttons x, y, z, a, b, c in order, and the AI uses them too.
Common animations that were not rendered (crouch, jump, hit reactions, ...) show idle frame 0, so the fighter stands in guard when it crouches, jumps or gets hit.

## Second example: Bennu, with wings, tail and the pixel-art look

```bash
node scripts/render.mjs --moves "examples/bennu/moves/*.json" --character examples/bennu/character.json --out out/bennu
node scripts/rig_debug.mjs --moves "examples/bennu/moves/*.json" --character examples/bennu/character.json --out out/bennu
python3 scripts/readability.py out/bennu
node scripts/pack.mjs --render out/bennu --ikemen /path/to/ikemen_copy --name bennu
node scripts/check.mjs --render out/bennu --moves "examples/bennu/moves/*.json" --character examples/bennu/character.json --char /path/to/ikemen_copy/chars/bennu
```

Bennu uses the Quaternius "Animated Human" rig (adult proportions) plus a character file that adds a bird head and crest, two 3-bone wing chains on the chest, a 2-bone tail chain on the hips, armour, anime shading with a warm Fresnel rim, the arcade pixel-art pass, and fire effects on the active frames. Phoenix Rise has a `"launch"`, so state 240 sends Bennu into the air.

## Compare sprite treatments before packing

When comparing visual styles, run these commands on an existing render. The viewer uses esbuild from the project’s development dependencies.

```bash
node scripts/style_preview.mjs --render out/bennu
node scripts/check_styles.mjs --render out/bennu
```

Open `out/bennu/styles/index.html` in a WebGL 2 browser. Pause and compare the [same contact pose](docs/images/bennu_styles.jpg) with keys 1–3. Check the wing tips, hand silhouette, planted foot, glow on the armour and visibility of the opponent through trails. Step one tick at a time with the arrow keys. Use Save PNG for matched comparisons. Check the jump apex and recovery at normal speed too.

Each atlas rectangle includes eight transparent pixels per side. The axis includes the same offset. The shader clamps lookups within that rectangle. Keep this padding when changing outlines. Adjust the bloom color thresholds for a different palette.

The preview samples the original 60 Hz timeline at the chosen cadence. It simulates hit-stop on the first active tick without checking collisions. The character file sets the default style. Bennu uses `"style": "marvelVsCapcom"` (Comic) over the anime-lit base render. The packer applies the Comic palette, halftone dots, ink and rim to the SFF and adds blue AfterImage trails to attack states. Style Lab buttons, bloom, playback cadence and simulated impact stay in the preview. Re-render after changing the character file and check the [packed result in Ikemen](docs/images/bennu_comic_ikemen.png).

## Character files: rigs, looks, chains and accessories

Pass `--character <file>` to render, rig_debug and check. The file picks the model and describes the look and the extra parts as data. Full reference: `reference/character.md`.

- **Rigs.** `assets/Traveler.glb` (KayKit Adventurers, CC0-1.0, chibi) is the default. `assets/quat_animated_human.glb` (Quaternius Animated Human, CC0-1.0, adult proportions) is the alternative; set `"model"` to it. Bone names of common rigs are mapped to the canonical names automatically.
- **Extra bone chains.** `"chains"` adds real child bones, parent-first, for wings, tails or crests. They are posed from move JSON like body bones and accept `delay`.
- **Accessories.** `"parts"` attaches rigid shapes (sphere, box, cylinder, cone, feather, plume, profile) to any bone; `"sleeves"` puts bracers or greaves on limbs.
- **Body shaping.** `"body.thicken"` gives a heavier build; `"body.collapseHead"` hides the human head in the geometry so another head can go on, keeping the head bone at scale 1 (never shrink the head bone itself: it shrinks everything attached to it).
- **Shading.** `"shading": { "preset": "cel" }` gives three bands with directional rim lighting. Use `"anime"` for screen-space ink and a Fresnel rim. Compare the same poses using `--shading cel` and `--shading anime`. Check that rim bands stay visible after quantization and check fine facial lines for flicker. Keep `"toon"` for the original style.
- **Pixel art.** `"pixel": { "mode": "arcade" }` defaults to a 160x120 art grid, hard alpha, limited palette, 1 px ink outline, 2x nearest upscale. `--pixel arcade|off` overrides it.
- **Effects.** `"fx"` defines named part groups that show only on keys with `"fx": "<name>"`.

Always look at the rig debug sheet (`out/rig_debug_sheet.png`) after adding chains: it draws the skeleton over key and extreme poses, with chain bones in gold. Wings must stay attached to the chest and the tail to the hips.

## Then change one thing and compare

1. **Pose with purpose.** Before editing JSON, write one line in `"intent"`: what just happened, and what does the fighter do about it?
   Example: "The opponent steps in close; the fighter dips low and drives the right fist up under the chin."
2. **Sketch the two extremes first.** Set the anticipation key (the dip, the wind-up) and the contact key (full extension), render, and look only at those two. Fill in the middle after both read well.
3. Change one angle or one tick at a time, re-render, and compare contact sheets.

## Workflow

1. Copy the skill to a working directory (see Setup). Copy the examples into `moves/` and render them.
2. For each move in the brief, write `moves/<name>.json` (schema below). Use group 0 for idle and a different group (e.g. 200 or 220) for each attack; group 20 for a walk.
3. Render, then open `out/contact_sheet.png` and look at it. Check:
   - Does the anticipation read? Does the contact pose read as the move named in the brief?
   - Does the red hitbox sit on the fist at the contact frames?
   - Does the attack return to the guard stance?
   - Any limb crossing the head or body in a way that breaks the silhouette?
   - For loops, is there a pop or a held frame where the loop restarts?
4. Revise the JSON and repeat until it reads well. Keep notes on what you changed.
5. Pack into the Ikemen copy, run `check.mjs`, then run Ikemen and capture a screenshot.

## Move JSON schema

```json
{
  "name": "uppercut",
  "intent": "one line: what just happened and what the fighter does about it",
  "group": 220,
  "loop": false,
  "interp": "step",
  "ticks": 20,
  "active": [7, 10],
  "hit_bones": ["handslot.r"],
  "delay": { "lowerarm.r": 1, "hand.r": 2 },
  "keys": [
    { "tick": 0, "phase": "guard", "bones": { "upperarm.r": [-35, 0, 0], "lowerarm.r": [-95, 0, 0] } },
    { "tick": 3, "phase": "dip", "bones": { "upperarm.r": [5, 0, 0] }, "hips_move": [0, -0.1, 0] }
  ]
}
```

| Field | Meaning |
|---|---|
| `group` | Sprite group. `0` = idle (required). Each other move can use any other group. |
| `action` | Optional action number, or list of action numbers, the move is packed as. Default: the group number; group 20 also fills action 21 (walk back). |
| `loop` | `true` for idle and walk. The move holds/interpolates from the last key back to key 0. |
| `interp` | `"step"` (default): each key holds until the next key, snappy arcade drawings. `"linear"`: smooth blend, good for breathing idle and walks. |
| `ticks` | Total length in ticks (60 per second). Default: last key tick + 1. |
| `keys` | Sorted by `tick`, first key at tick 0. Each key: `tick`, optional `phase` label, `bones`, optional `hips_move`, optional `fx`. |
| `bones` | `{ "bone": [rx, ry, rz] }` degrees, or `{ "bone": { "rot": [rx, ry, rz], "move": [dx, dy, dz] } }`. Bones not listed stay at rest. Chain bones from the character file are allowed. |
| `hips_move` | Shortcut for moving the hips `[dx, dy, dz]` in model units. |
| `fx` | On a key: name of an effect in the character file to show from this key on, or `null` to hide effects. |
| `active` | `[startTick, endTick]`, inclusive: ticks where the attack can hit. Clsn1 is computed only there. |
| `hit_bones` | Bones whose projected position forms the hitbox. Default `["handslot.r"]` (right fist tip; falls back to `hand.r` on rigs without hand slots). Use `toes.r` for a kick. |
| `hit_radius` | Half-size of the hitbox in pixels around the hit bone (default 9). |
| `delay` | Per-bone overlap in ticks: that bone reads the motion from N ticks earlier, so a forearm can lead and the wrist follow. Try 1-2. Works on chain bones too (wing tips, tail tip). |
| `launch` | For rising moves: `{ "tick": 5, "x": 2.8, "y": -9.6, "gravity": 0.72 }`. Pack writes the state so the fighter becomes airborne at `tick` with this velocity (up is NEGATIVE y), falls with `gravity`, and returns to stand on landing. |
| `damage` | Optional damage of the packed attack state. |

### Bones, parent-first, and rotation directions

```
root > hips > spine > chest > head
chest > upperarm.l > lowerarm.l > wrist.l > hand.l > handslot.l
chest > upperarm.r > lowerarm.r > wrist.r > hand.r > handslot.r
hips  > upperleg.l > lowerleg.l > foot.l > toes.l
hips  > upperleg.r > lowerleg.r > foot.r > toes.r
chest > wing*_shoulder > wing*_mid > wing*_tip     (only if the character file adds them)
hips  > tail_base > tail_tip                        (only if the character file adds them)
```

- Rotations are `[rx, ry, rz]` in degrees in character space, on top of the rest pose. Forward (+Z) is screen RIGHT.
- **Arms:** `rx` NEGATIVE swings the arm FORWARD; `rx` POSITIVE swings it BACK.
- **Elbows (lowerarm):** `rx` NEGATIVE bends the elbow (hand back); `rx` POSITIVE straightens it forward.
- **Torso (chest/spine/hips):** `rx` POSITIVE leans FORWARD. `ry` turns the body; keep it within about 30 degrees or the side view turns into a front/back view.
- **Legs:** `rx` NEGATIVE swings the leg FORWARD. **Knees (lowerleg):** `rx` POSITIVE bends the knee.
- Full table, measured poses and limits: `reference/rig.md`.

### Timing tips

- Overlap: give a child bone a small `delay` so it follows its parent (for example `lowerarm.r` 1, `hand.r` 2). Compare with delay 0.
- Leave a few ticks of hold after the last key when using `delay`, so delayed bones return to the stance.
- 90s arcade timing: anticipation about 3-5 ticks, active 3-4 ticks, recovery 6-8 ticks.

### Loop seams

A loop restarts from its last tick back to tick 0. If that step is much bigger than the other tick-to-tick steps, you see a pop; if it is much smaller, you see a held frame.
**Fix:** space the keys evenly around the loop, so the time from the last key back to tick 0 (through `ticks`) equals the spacing of the other keys. Example: keys at 0, 8, 16, 24 with `"ticks": 32`. A last key at 30 with `"ticks": 32` leaves only 2 ticks to return and pops.
`check.mjs` reports the seam as a ratio of the typical step: above 2.0 fails (pop), below 0.3 warns (held frame).

## Commands

| Command | What it does |
|---|---|
| `node scripts/render.mjs --moves "moves/*.json" --out out [--character character.json] [--model assets/x.glb] [--shading cel\|toon\|anime] [--pixel arcade\|off] [--palette 63]` | Validates move JSON, renders every tick to indexed transparent PNGs (`out/frames/`), writes `out/frames.json` (axes, boxes, bone projections, checks, launch data), `out/contact_sheet.png`, preview GIFs and `out/render_summary.json` (ms per frame). |
| `node scripts/rig_debug.mjs --moves "moves/*.json" [--character character.json] --out out [--poses 6]` | Writes `out/rig_debug_sheet.png`: the skeleton drawn over key and extreme poses. Flags any bone scaled to zero. |
| `node scripts/pack.mjs --render out --ikemen <copy> --name threef [--map group:action,...] [--out dir]` | Writes `<copy>/chars/threef/` with an SFF v2 built by FightForge's `writeSff`, an AIR with the rendered actions plus stance frames for common animations, and original minimal `.def`, `.cmd`, `.cns` and an empty `.snd`. No template character is copied. |
| `node scripts/check.mjs --render out [--moves "moves/*.json"] [--character character.json] [--char <copy>/chars/threef]` | Runs the quality checks below. Exit code 1 if any FAIL. |

## Quality checks

- Move JSON is valid (known bones, including chain bones from the character file, sorted ticks, first key at tick 0).
- Character file: chains have uniquely named bones.
- Determinism: frame 0 is rendered twice and must be identical.
- Loop seam: for loops, the last tick must be close to the first tick, and the seam step must not be a pop compared with the typical tick-to-tick change.
- Room to move: the silhouette must stay inside the 320x240 frame; a warning appears under 4 px padding.
- Hit fist near the head on active ticks is reported as a warning (fine for an uppercut to the chin, bad for a straight punch).
- Clsn1 exists on active ticks and reaches in front of the body.
- Packed character: every sprite the .air references exists in the .sff, at least one attack action has Clsn1, every rendered move is an action in the .air, and every move with `launch` has a state that sets an upward velocity.
- Packed character files do not mention Kung Fu Man / KFM.

Hitboxes and hurtboxes are computed, not guessed: Clsn1 is a box around the projected `hit_bones` positions on active ticks; Clsn2 boxes come from the projected head, chest, hips and feet bones plus the silhouette bounds.

## Limits and handoff notes

- Rigs: KayKit "Traveler" (CC0-1.0) is a chibi knight with short arms, so punches reach less far. Quaternius "Animated Human" (CC0-1.0) has adult proportions. Licenses are in `assets/`.
- Traveler stands about 205 px tall in a 320x240 localcoord frame; Bennu uses a 1 px pixel grid and 0.66 uniform scale in Ikemen.
- Sprites contain no shadows or scenery; Ikemen draws its own shadow.
- Packed characters use original minimal logic: stand attacks on buttons, AI attacks, walk, and common states from Ikemen GO. There are no throws, crouching attacks, air attacks or specials until you add those states yourself.
- Known-bad angles and pose measurements: `reference/rig.md`. Add your own notes there for the next artist or agent.
