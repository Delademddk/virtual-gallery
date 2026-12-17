# Blender lightmap handoff for AZANIA

> **Status: open handoff (waiting on the modelling team).** Lightmap images are in `public/textures/lightmaps/` but are not connected. Overview: [assets-and-blender.md](assets-and-blender.md#6-baked-lighting-lightmaps).
>
> **Checked 9 December 2026 against the hosted `Virtual_Gallery_Final.glb`:** no mesh has a second UV set (`TEXCOORD_1`), 648 of 766 mesh parts have no UVs at all, and the walls and ceiling are split differently from the bake atlases. The existing PNGs (8-bit, 1024 px, noisy) therefore cannot be mapped. The website lights the room in real time instead (see [design-and-animation.md](design-and-animation.md#5-gallery-lighting)); a valid bake would let it drop most of the fill light.

Send these together from the same saved Blender scene:

1. A newly exported `Virtual_Gallery_Final.glb`, the source `.blend`, and all saved bake images. Keep existing mesh names, origin, scale and display positions so navigation, collision and tour targets stay aligned.
2. Two UV sets on every baked mesh: base-material UVs first (`UVMap`, exported as `TEXCOORD_0`) and the actual baked lightmap UVs second (`LightmapUV`, exported as `TEXCOORD_1`). Use unique, non-overlapping islands within 0–1 across ALL meshes sharing an atlas. Leave padding between islands and bake with an edge margin (start with 16 px at 2048 and inspect seams). Do not re-unwrap after baking.
3. Export glTF Binary (.glb) with UVs, normals and materials. Enable Export all UV maps if available; some exporters otherwise omit unused UV layers. Check the EXPORTED file really contains both TEXCOORD_0 and TEXCOORD_1. Merely having two UV layers in the .blend is insufficient.
4. A mapping table with exact exported mesh name, material slot/name if needed, bake filename, UV set and bake type. Example only: `FloorMesh | FloorMaterial | BAKE_FLOOR.png | TEXCOORD_1 | Diffuse Direct+Indirect, Color off`. Provide real exported names for BAKE1–BAKE8; filenames alone do not identify their target meshes. If one material is shared by meshes with different bakes, identify each mesh separately.
5. Record the bake settings and color encoding. For the proposed separate diffuse-lighting workflow use Cycles > Diffuse, Direct + Indirect enabled, Color disabled; keep base colors/textures separate. A Combined bake already contains surface appearance and needs a different material setup. If the existing images are Combined, AO-only or color-only, tell us rather than renaming or assuming they are lightmaps. We will tune or disable overlapping real-time diffuse lighting when applying a full direct+indirect bake.
6. Prefer scene-linear half-float OpenEXR for lighting range, with no AgX/Filmic/display look baked in. Existing PNGs may be usable: state their bit depth and whether their stored values are linear or sRGB-encoded. Save the images explicitly to disk; packing them inside .blend alone does not make them available to the website. Suggested first pass: 2048 px per atlas, larger only where visible detail requires it.
7. Include a Blender reference render and screenshots of the UV layers, bake settings and export settings, plus one reimport check of the GLB. A floor/wall test export first is useful before rebaking every exhibit.

Suggested repository destinations: model under `public/models/`, saved maps under `public/textures/lightmaps/`, and mapping/settings alongside this document. If the full model stays hosted on R2, provide its updated URL or replace the hosted file and tell us; uploading a .blend alone does not update the browser model.

The site will explicitly bind each lightmap to its intended mesh/material and UV channel. Standard glTF export does not automatically configure Three.js material.lightMap from arbitrary Blender bake nodes.

References:
- https://docs.blender.org/manual/en/latest/render/cycles/baking.html
- https://threejs.org/docs/pages/MeshStandardMaterial.html
