# three-fighter

Agent skill: build Ikemen GO fighter sprites from a rigged three.js model — moves as JSON, contact-sheet self-review, bone-derived hitboxes.

An AI agent (or a person) reads [`SKILL.md`](SKILL.md), writes each move as a JSON keyframe file from a text brief, renders it with headless three.js, looks at the contact sheet, and revises. Hitboxes and hurtboxes are computed from the projected bone positions, and the result is packed into an Ikemen GO character folder.

![Bennu before and after in Ikemen GO](docs/images/bennu_comparison.png)

Both captures use Ikemen GO 1.0.0, the Training Room and Kung Fu Man. The redesign combines changes to geometry, poses, lighting and game scale. See the [turnaround](docs/art/bennu/model-turnaround.png), [combat poses](docs/art/bennu/combat-poses.png) and [art guide](docs/character-art.md).

![Bennu contact sheet](docs/images/bennu_contact_sheet.png)

*Bennu (example character): idle, walk, Wing Slash and Phoenix Rise. Blue boxes are hurtboxes, red boxes are hitboxes.*

## Shared fighter benchmark

Stock Kung Fu Man is the first gameplay opponent for every new fighter. Follow the [testing order](SKILL.md#first-opponent-for-every-new-fighter). Run FightCheck and the controlled throw first. Use a Character Engine checkout with `benchmark smoke` support. Review the single round before the ten fresh rounds. Other requested opponents are for visual previews or later roster testing.

Use a trusted Character Engine checkout for the [shared benchmark](https://github.com/open-fighter-labs/character-engine/tree/main/benchmark). Copy [Bennu’s example profile](examples/bennu/benchmark.json) for each fighter. This example describes the current single launcher and no buff. Set the folder, internal name, style, combo target and actual state numbers. Preserve the file with the fighter source. The settings measure intent and never change the CPU's decisions.

```sh
npm run benchmark -- check --engine ../character-engine --game ../ikemen --fighter out/chars/bennu --profile examples/bennu/benchmark.json
npm run benchmark -- smoke --engine ../character-engine --game ../ikemen --fighter out/chars/bennu --profile examples/bennu/benchmark.json --out out/bennu-first --record
# Review out/bennu-first/review.html before starting the series

npm run benchmark -- run --engine ../character-engine --game ../ikemen --fighter out/chars/bennu --profile examples/bennu/benchmark.json --out out/bennu-review --record
```

Use a trusted Linux game copy with stock KFM, Xvfb and FFmpeg. The minimal preview pack can lack the standard throw poses. Resolve missing sprites in Character Engine before release. Review the entire report with the original logs. The adapter delegates to Character Engine and has no second scoring implementation.

## Quickstart

Needs Node.js 22+, Python 3 with Pillow, and Chrome/Chromium (`CHROME_PATH` if it is not at `/usr/bin/google-chrome`).

```bash
git clone https://github.com/open-fighter-labs/three-fighter.git
cp -r three-fighter my-fighter && cd my-fighter   # work in a copy
npm install

# default rig: KayKit Traveler, toon look
mkdir -p moves && cp examples/idle.json examples/uppercut.json moves/
node scripts/render.mjs --moves "moves/*.json" --out out
node scripts/pack.mjs --render out --ikemen /path/to/ikemen_copy --name threef
node scripts/check.mjs --render out --moves "moves/*.json" --char /path/to/ikemen_copy/chars/threef

# example character: Bennu, Quaternius human + wings, tail, anime shading, pixel-art pass
node scripts/render.mjs --moves "examples/bennu/moves/*.json" --character examples/bennu/character.json --out out/bennu
node scripts/rig_debug.mjs --moves "examples/bennu/moves/*.json" --character examples/bennu/character.json --out out/bennu
python3 scripts/readability.py out/bennu
node scripts/pack.mjs --render out/bennu --ikemen /path/to/ikemen_copy --name bennu
node scripts/check.mjs --render out/bennu --character examples/bennu/character.json --moves "examples/bennu/moves/*.json" --char /path/to/ikemen_copy/chars/bennu
```

Then run the Ikemen copy headless, for example:

```bash
cd /path/to/ikemen_copy && xvfb-run -a -s "-screen 0 1152x672x24" ./Ikemen_GO -p1 bennu -p2 kfm -s stages/stage0.def -rounds 1 -p1.ai 8 -p2.ai 8
```

![Bennu performing Phoenix Rise in Ikemen GO with the Comic default](docs/images/bennu_comic_ikemen.png)

**Bennu defaults to Comic.** The in-game capture above shows the packed halftone shadows and blue attack trail. The earlier redesign comparison and contact sheet show the base render before the Comic pass.

## Compare three styles on one sprite sheet

![Bennu in Anime, Arcade and Comic at the same Wing Slash tick](docs/images/bennu_styles.jpg)

After rendering Bennu, build and check the offline viewer with the development dependencies installed.

```bash
node scripts/style_preview.mjs --render out/bennu
node scripts/check_styles.mjs --render out/bennu
```

Open `out/bennu/styles/index.html` in a WebGL 2 browser. The HTML includes Three.js and the full sheet. The builder also writes `atlas.png` and `atlas.json` for reuse. Pause with Space, step with the arrow keys and press 1, 2 or 3 to compare the same pose. Enable Sparring to see a mirrored training partner. Save PNG captures the stage at 960 × 540.

| Style | Target cadence | Treatment |
| --- | --- | --- |
| Anime | 15 fps | Warm rim, selective bloom and five ticks of hit-stop |
| Arcade | 24 fps | Nearest sampling, pixel snapping, CRT scanlines and four ticks of hit-stop |
| Comic | 30 fps | Heavy ink, halftone shadows, four blue afterimages on attacks and dashes, and three ticks of hit-stop |

The [presets](scripts/styles/presets.js) drive one [sprite shader](scripts/styles/sprite.glsl). Bloom uses color thresholds tuned for Bennu’s cyan cores and orange flames. Materials with similar colors can glow too. The viewer simulates motion and contact. The character's `style` selects the initial preview and travels with `frames.json` to the packer. Bennu uses `"style": "marvelVsCapcom"`. During packing, Comic adds ink, halftone shading, saturated colours and a cyan rim to the indexed sprites. Ikemen draws the attack trails using its AfterImage controller. Bloom and the preset playback cadence stay in the viewer. The game keeps its original timing and collision boxes.

To use the previous export, remove `style` from the character file, render again and repack. Switching buttons in the viewer only changes the preview.

## How agents use it

1. Copy the skill to a working directory. **Agents work in a copy and never edit the skill folder.**
2. Read `SKILL.md`. Use the [art guide](docs/character-art.md), a turnaround and combat poses to plan the model. Check rendered key poses at match size before filling in the animation.
3. For each move in the brief, write `moves/<name>.json`: key poses with bone rotations, timing, active ticks, optional follow-through `delay`, optional `launch` for rising moves.
4. Render, look at the contact sheet, change one thing, compare. Pose with purpose: key the extremes first.
5. For characters with wings, tails or other extra parts, write a character file (`reference/character.md`) and check the rig debug sheet.
6. Pack into a copy of an Ikemen GO install, run `check.mjs`, run Ikemen and look at a screenshot or clip.

![Bennu rig debug sheet](docs/images/bennu_rig_debug_sheet.png)

*Rig debug sheet: the skeleton over key poses. Chain bones (wings, tail) are gold.*

## What's in the box

| Path | What it is |
|---|---|
| `SKILL.md` | The skill instructions for agents. |
| `scripts/render.mjs` | Renders move JSON to indexed sprites, contact sheet, preview GIFs and `frames.json`. |
| `scripts/readability.py` | Compare colored key poses with grayscale and silhouette at game scale. |
| `scripts/rig_debug.mjs` | Skeleton overlay sheet for checking rigs and extra bone chains. |
| `scripts/pack.mjs` | Packs an Ikemen GO character: SFF v2, AIR, and original minimal DEF/CMD/CNS. |
| `scripts/check.mjs` | Quality checks: JSON validity, determinism, clipping, loop seams, hitboxes, packed character, launch states. |
| `scripts/character.js` | Data-driven bone chains, accessories, body shaping and effects. |
| `reference/rig.md`, `reference/character.md` | Rig reference and character file reference. |
| `examples/` | Traveler idle and uppercut; `examples/bennu/` Bennu character file and four moves. |
| `assets/` | The two CC0 rigs and their licenses. |
| `vendor/fightforge/` | FightForge's PNG and SFF v2 writers. |

## Rig licenses

| Rig | File | License |
|---|---|---|
| KayKit "Traveler" (default), from the KayKit Adventurers Character Pack by Kay Lousberg | `assets/Traveler.glb` | CC0-1.0, see [`assets/LICENSE-KayKit-Adventurers.txt`](assets/LICENSE-KayKit-Adventurers.txt) |
| Quaternius "Animated Human" (alternative, adult proportions) | `assets/quat_animated_human.glb` | CC0-1.0, see [`assets/LICENSE-Quaternius-Animated-Human.txt`](assets/LICENSE-Quaternius-Animated-Human.txt) |

The skill code is MIT (see [`LICENSE`](LICENSE)). The models keep their CC0 notices.

Characters packed by this skill use original minimal character files written by `pack.mjs`; no template character is copied. Common states come from your own Ikemen GO install.

## Filing issues

Please [open an issue](https://github.com/open-fighter-labs/three-fighter/issues) for bugs and feature requests. Use the bug or feature template.

For a bug, include:

- the command you ran and the full output or error,
- the move JSON and character file (if any) that reproduce it,
- the contact sheet or rig debug sheet image,
- versions: `node --version`, the three.js version from `package-lock.json`, and your OS. If it happens in game, the Ikemen GO version and the log.

Please do not attach ripped game sprites or other copyrighted art.
