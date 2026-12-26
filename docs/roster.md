# Five fighters for testing the skill

![Attack frames decoded from the five packed SFF files](images/five-fighters.png)

Each folder contains a character file and separate JSON moves. All five use the Quaternius Animated Human rig. See the linked design sheets for the turnaround, guard and attack poses. The sprites simplify the painted costume and facial details for the side camera.

| Fighter and art | Input x | Input y | What to inspect |
| --- | --- | --- | --- |
| [Kaia](art/roster/kaia.png) | Flash Jab | — | The ponytail follows a high guard with a two-tick delay. The yellow glove leads the strike. |
| [Anvil](art/roster/anvil.png) | Pile Driver | — | The piston fist has a longer windup. Check helmet clearance and the boots under the shin plates. |
| [Lotus](art/roster/lotus.png) | Petal Strike | — | The articulated tail follows the hips. The petals are decorative and stay outside the attack box. |
| [Sable](art/roster/sable.png) | Fox Kick | [Moon Arc](../examples/sable/moves/moon_arc.json) | The attack box rises with the lead foot and toes across three airborne poses. |
| [Renzo](art/roster/renzo.png) | Iron Cross | [Blue Comet](../examples/renzo/moves/blue_comet.json) | The projectile separates from the hand and travels through recovery. The casting pose cannot deal melee damage. |

The inputs are logical Ikemen buttons. The examples use single-button specials for repeatable tests. They include guard, walking and the attacks shown above. Common reactions still reuse the default stance. These are sample move sets with silent sound banks.

## Rebuild and verify

Use the [skill setup](../SKILL.md#setup-once) in a working copy. The following Bash commands write generated files under `out/`. Use an empty output directory for a clean run.

```bash
set -e
for fighter in kaia anvil lotus sable renzo; do
  src="examples/$fighter"
  out="out/$fighter"
  node scripts/render.mjs --character "$src/character.json" --moves "$src/moves/*.json" --out "$out"
  node scripts/rig_debug.mjs --character "$src/character.json" --moves "$src/moves/*.json" --poses 10 --out "$out"
  python3 scripts/readability.py "$out"
  node scripts/pack.mjs --render "$out" --out out/chars --name "$fighter"
  node scripts/check.mjs --character "$src/character.json" --moves "$src/moves/*.json" --render "$out" --char "out/chars/$fighter"
  node scripts/style_preview.mjs --render "$out"
  node scripts/check_styles.mjs --render "$out"
done
node scripts/check_examples.mjs
```

Inspect each `readability.png`, `rig_debug_sheet.png` and `styles/index.html`. The viewer previews release and travel during the move. Ikemen handles collision, the independent lifetime of a shot and actual hit reactions.

Copy the five generated character folders into the `chars/` directory of an Ikemen GO test installation. From the engine directory, run a training-room match with the installed executable, for example `./Ikemen_GO -p1 renzo -p2 kfm -s stages/stage0.def -rounds 1`. Change the first fighter to repeat the test.

## Match checks

- Fire Blue Comet from the opening distance. Confirm that the shot connects once at range and disappears on impact. The cast releases at zero-based tick 11. Move the opponent farther away to see the shot outlive the casting state.
- Walk Sable close to the opponent and press y. Check the kick at ticks 6, 9 and 12, then verify the landing and return to guard. Repeat out of range to test a miss.
- Try each normal from both sides of its reach. Watch the silhouette, the hit reaction and the return to guard. Confirm the accessory never deals damage.

The first walk cycles stepped too far between the last frame and the first. The revised cycles hold each foot plant for a second tick. The check can flag these brief holds on Lotus, Sable and Renzo, plus the settling pose in Renzo's idle. Review the loop in motion before adjusting those keys.
