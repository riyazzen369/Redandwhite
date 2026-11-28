# Mayla: GLB build request

Deliver ONE file: `mayla.glb` (glTF 2.0 binary). Drop it in `Redandwhite/assets/models/mayla.glb`.

## 1. Character
- Name: Mayla, sales guide of "The Red and White Design Studio" (Trichy, India).
- Face: Indian woman, late 20s, warm medium-brown skin, long wavy black hair past the shoulders, defined brows, soft confident smile, dark almond eyes.
- Body: athletic, gym-fit, hourglass, 1.70 m tall, natural proportions (tasteful, professional, not exaggerated).
- Outfit (must match the reference photos supplied with this brief):
  - Crimson red knee-length fitted dress, long sleeves, matte fabric with subtle weave, modest neckline.
  - Black wide-brim boater hat with a crimson ribbon band (separate mesh).
  - Sheer black stockings (opaque-to-sheer gradient, slight sheen).
  - Black high-heel pumps (about 9 cm heel).
  - Props, SEPARATE meshes parented to the hand bones: a slim cream folder in the left hand, and a 10-inch tablet (screen mesh with its own material named `TabletScreen`, so the site can show live content).

## 2. Geometry
- Triangles: 35,000 to 60,000 total (mobile-safe). Quads triangulated, clean topology, no n-gons, no intersecting shells.
- Separate meshes: Body, Head/Face, Hair, Hat, Dress, Stockings, Shoes, Folder, Tablet.
- Scale: metres. Origin at the floor between the feet. Facing +Z, up +Y. Apply all transforms, no negative scale.

## 3. Materials and textures (PBR metal-roughness)
- At most 6 materials. Textures: 2048x2048 max (hair, hat and face 2048; others 1024).
- Maps: baseColor, normal, occlusion-roughness-metallic packed (ORM). sRGB for baseColor only.
- Hair: alpha-blend or alpha-clip cards with a baked hair-direction look. Eyes: wet look with a specular highlight.
- Dress: crimson `#8E1B24` base, rough 0.6. Stockings: roughness 0.35. Shoes: roughness 0.25.
- No embedded lights, cameras or environment.

## 4. Skeleton and rig
- Humanoid skeleton with Mixamo-compatible bone names (`mixamorig:Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`, `LeftArm`... `LeftHand` and fingers, `LeftUpLeg`... `LeftToeBase`).
- One skinned mesh set, max 4 influences per vertex, no unweighted vertices.
- Dress skirt and hair: either weighted to the leg/head bones or with a simple secondary chain (skirt chain 2 bones, hair chain 3 bones).
- Face blendshapes (morph targets) if possible: `blink`, `smile`, `mouthOpen` (for talking), `browUp`.

## 5. Animations (all in the same GLB, 30 fps, names exact)
| Name | Length | Loop | Description |
|---|---|---|---|
| `Idle` | 4 s | yes | relaxed standing, light breathing and weight shift, holding the folder |
| `Walk` | 1.1 s | yes | slow, elegant catwalk: heel-to-toe, feet crossing the centre line, hips swaying, shoulders stable, head level, arms soft. Root motion removed (in place). Left and right foot contacts at 0% and 50%. |
| `Welcome` | 3 s | no | faces camera, small wave with the right hand and a slight bow, smiling |
| `TabletShow` | 3 s | no | raises the tablet to chest height, turns it toward the camera, holds, then lowers |
| `Talk` | 4 s | yes | subtle head and hand gestures while speaking (use with the `mouthOpen` morph) |
| `TurnLeft`/`TurnRight` | 0.9 s | no | in-place 90 degree turn |
- Every clip must start and end on a pose that blends cleanly with `Idle`.

## 6. File limits
- Total size: 8 MB or less. Use Draco or meshopt geometry compression, KTX2 or WebP textures if the tool supports it.
- Must open without errors in https://gltf-viewer.donmccurdy.com and the `gltf-validator` (0 errors).
- Do not embed copyrighted likenesses of real people.

## 7. How to produce it (pick one)
1. **Image to 3D, then rig:** generate a clean A-pose front, back and side turnaround of Mayla (neutral light grey background, no shadows), turn it into a 3D mesh with an image-to-3D tool (Meshy, Tripo, Hunyuan3D), auto-rig and animate it in Mixamo or Blender, then export GLB.
2. **Blender Python:** ask the assistant for a Blender script that builds the character from primitives, rigs it, creates the 6 animations above and exports `mayla.glb`. Expect a stylised result.
3. **Ready Player Me or similar avatar builder:** build the look, export GLB with the Mixamo animation set, then tint the dress crimson.

## 8. Acceptance checklist
- [ ] One `mayla.glb`, 8 MB or less, validator 0 errors.
- [ ] Hat, red dress, black stockings, heels clearly visible and correct.
- [ ] `TabletScreen` material present; tablet and folder are separate meshes.
- [ ] Animation names exactly: `Idle`, `Walk`, `Welcome`, `TabletShow`, `Talk`, `TurnLeft`, `TurnRight`.
- [ ] `Walk` loops with no foot sliding and no pop at the loop point.
