# Designing fighters for the side camera

Judge the exported fighter at match size. The original Bennu uses a 2-pixel grid and is 212 pixels tall in guard before engine scaling. The 320 × 240 training room leaves little space for his crest, the floor and the HUD. The updated design keeps detail in the source sprites and sets the match size separately.

## Art direction

1. **Draw the silhouette first.** The player should recognize the fighter, facing direction and attack even in solid black. Bennu has a swept crown, hooked bill and a divided fan of feathers. Keep a visible gap between the bill and forward glove in guard. [Riot's clarity article](https://www.leagueoflegends.com/en-us/news/dev/clarity-in-league/) discusses recognition, visual priorities and how effects communicate attack range.
2. **Group light and dark areas.** Use a limited set of strong light shapes near the face and hands. Give the lower body quieter, broader shapes. Check the result in grayscale against light and dark stages. These choices adapt [Valve's Character Art Guide](https://support.steampowered.com/kb/9334-YDXV-8590/dota-2-workshop-character-art-guide) to a side view.
3. **Pose for the camera.** Block guard, anticipation, contact and recovery before adding secondary motion. Keep the striking limb clear of the face at contact. Reserve the brightest effects for the active ticks. The [Arc System Works GDC session overview](https://www.gdcvault.com/play/1022031/GuiltyGearXrd-s-Art-Style-The) describes the broader goal of keeping a 2D fighting-game aesthetic in 3D. The profile meshes and pose choices here are specific to three-fighter.

## Three.js decisions

The links below match the pinned r170 renderer.

- Keep an [orthographic camera](https://github.com/mrdoob/three.js/blob/r170/docs/api/en/cameras/OrthographicCamera.html) and a stable axis. Depth changes then preserve apparent size. Fit once, then check all moves for clipping.
- Use [nearest filtering for the toon gradient](https://github.com/mrdoob/three.js/blob/r170/docs/api/en/materials/MeshToonMaterial.html) to preserve discrete light bands. Keep lighting in linear space and output in [sRGB](https://github.com/mrdoob/three.js/blob/r170/docs/manual/en/introduction/Color-management.html) before matching the display palette. Use unlit materials selectively for graphic details such as the eye and wing markings.
- Measure [posed skin](https://github.com/mrdoob/three.js/blob/r170/docs/api/en/objects/SkinnedMesh.html) per frame. Use [visible traversal](https://github.com/mrdoob/three.js/blob/r170/docs/api/en/core/Object3D.html) so effects under hidden parents cannot enlarge the camera fit or collision bounds. Check the actual AIR boxes against the sprites as well. Decorative wing tips should not decide how easily a character can be hit.

## Review each export

Run from the project root with the example files in place. Use a separate working directory for generated files.

```sh
node scripts/render.mjs --character examples/bennu/character.json --moves "examples/bennu/moves/*.json" --out out
python3 scripts/readability.py out
node scripts/pack.mjs --render out --out /path/to/ikemen_copy/chars --name bennu
node scripts/check.mjs --character examples/bennu/character.json --render out --moves "examples/bennu/moves/*.json" --char /path/to/ikemen_copy/chars/bennu
```

Inspect `readability.png` for color, grayscale and silhouette at the configured local scale. Inspect `keys_*.png` for hitbox alignment and `contact_sheet.png` for foot sliding, jumps at the loop boundary and missing effects. Run a match with a reference opponent. Compare the same stage, camera, player slots and move phases before and after. Check that both attacks recover and the opponent reacts. The generated review sheet cannot predict camera zoom, HUD overlap or the engine's final resampling.
