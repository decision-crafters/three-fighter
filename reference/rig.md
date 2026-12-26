# Rig reference

This page describes the default rig, KayKit "Traveler". The alternative rig, Quaternius "Animated Human" (`assets/quat_animated_human.glb`, CC0-1.0, see `assets/LICENSE-Quaternius-Animated-Human.txt`), uses the same canonical bone names and the same rotation directions; it has no `handslot` bones, so use `hand.r` / `hand.l` (the default hit bone falls back to `hand.r`). Extra chain bones added by a character file (wings, tail, crest) are listed in `reference/character.md`.

## KayKit "Traveler" (CC0-1.0)

Source: Kay Lousberg, KayKit Adventurers Character Pack 1.0 (CC0-1.0). See `assets/LICENSE-KayKit-Adventurers.txt`.
The file is `assets/Traveler.glb`. It is a stylised chibi humanoid with a helmet and cape, in its Idle pose.

## Bone hierarchy (parents first)

```
root
└─ hips
   ├─ spine
   │  └─ chest
   │     ├─ head
   │     ├─ upperarm.l ─ lowerarm.l ─ wrist.l ─ hand.l ─ handslot.l (left fist tip)
   │     └─ upperarm.r ─ lowerarm.r ─ wrist.r ─ hand.r ─ handslot.r (right fist tip)
   ├─ upperleg.l ─ lowerleg.l ─ foot.l ─ toes.l
   └─ upperleg.r ─ lowerleg.r ─ foot.r ─ toes.r
```

The dots are optional: `upperarm.r` and `upperarmr` are the same bone. The rig also has IK/control bones
(`kneeIK.*`, `elbowIK.*`, `handIK.*`, `*roll*`, `IK-*`). They do not deform the mesh, and the renderer rejects them.

A child follows its parent. Turning `chest` carries both arms and the head; turning `upperarm.r` carries the elbow, wrist and fist.

## Character space and rotation directions

Every rotation is `[rx, ry, rz]` in degrees, an XYZ Euler rotation in character space, applied on top of the rest pose.

- `+Z` = forward, the way the character faces. On screen, forward is to the RIGHT.
- `+Y` = up.
- `+X` = the character's own left. The camera sits on the character's right side.
- `hips` also accepts `"move": [dx, dy, dz]` in model units (1 unit = 83.5 px). `dz` > 0 steps forward, `dy` < 0 lowers the body.

Measured by rotating one bone 45 degrees from rest and watching where its end goes:

| Bone | rx negative | rx positive | other |
|---|---|---|---|
| upperarm.r / upperarm.l | swings the arm FORWARD and up | swings the arm BACKWARD | rz: upperarm.r negative raises the arm out to the side (mirrored for .l) |
| lowerarm.r / lowerarm.l (elbow) | bends the elbow, hand swings BACK | straightens / swings the hand FORWARD | |
| wrist.r / hand.r | small: tips the fist back | small: curls the fist forward | |
| chest / spine / hips | leans BACK | leans FORWARD | ry turns the torso: negative turns toward the camera, positive toward the back |
| upperleg.r / upperleg.l | swings the leg FORWARD | swings the leg BACK | |
| lowerleg.r / lowerleg.l (knee) | reverse bend | bends the knee (heel back) | |
| head | nods back | nods forward | ry turns the head |

Useful measured poses (guard stance as the base: upperarm.r -35, lowerarm.r -95, upperarm.l -45, lowerarm.l -100):

| Pose | Bones | Right fist position (x forward, y up, relative to the axis at the feet) |
|---|---|---|
| guard | upperarm.r -35, lowerarm.r -95 | (11, 107) |
| straight punch, arm extended | upperarm.r -85..-90, lowerarm.r -5..0 | (39, 98) |
| uppercut, fist up at chin height | upperarm.r -90, lowerarm.r -60 | (12, 114) |

## Limits and known-bad angles

- The arms are short and stubby. A fully extended straight punch reaches only about 39 px in front of the axis, so attacks look short compared with a full-size fighter.
- The helmet is huge. A fist raised above about y = 125 px passes in front of the helmet and can look like it goes through the head.
- Large `ry` on chest/hips (beyond about 30 degrees) turns the body toward or away from the camera, so the side view becomes a front or back view.
- `hips_move` dy below about -0.12 with bent knees pushes the feet through the ground line.
- Angles beyond +-180 are accepted but usually mean a sign mistake.
- Per-bone `delay` makes the delayed bone lag, so the last frames of an attack can end before the delayed bone returns. Leave a few ticks of hold at the end (`"ticks"` larger than the last key tick + delay).

