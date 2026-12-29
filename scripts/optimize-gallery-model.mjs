// Optimises the AZANIA room GLB without visible change (checked 9 Dec 2026):
// removes unused tangents, stores attributes at sensible precision
// (KHR_mesh_quantization) and compresses geometry (EXT_meshopt_compression,
// decoded in the browser by Three's bundled MeshoptDecoder).
//
// The tools are not project dependencies. Install them without saving, then run:
//   npm install --no-save @gltf-transform/core@4 @gltf-transform/extensions@4 \
//     @gltf-transform/functions@4 meshoptimizer@0.22
//   node scripts/optimize-gallery-model.mjs in.glb out.glb [--no-meshopt]
// Publish the result under a new, versioned filename (see docs/gallery-asset-cache.md).
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { prune, dedup, quantize, meshopt } from "@gltf-transform/functions";
import { MeshoptEncoder, MeshoptDecoder } from "meshoptimizer";
import { statSync } from "node:fs";
const [input, output, flag] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder, "meshopt.decoder": MeshoptDecoder });
const doc = await io.read(input);
const root = doc.getRoot();
// 1. Tangents are only used by normal maps; this model has none.
const usesNormalMaps = root.listMaterials().some((m) => m.getNormalTexture());
let removed = 0;
if (!usesNormalMaps) for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) { const t = prim.getAttribute("TANGENT"); if (t) { prim.setAttribute("TANGENT", null); removed++; } }
console.log("normal maps:", usesNormalMaps, "| tangents removed from", removed, "primitives");
// 2. Remove unused data and identical buffers (materials are kept separate on purpose).
await doc.transform(
  dedup({ propertyTypes: ["Accessor", "Mesh", "Texture"] }),
  prune({ keepAttributes: true, keepLeaves: true }),
  // 3. Store attributes at sensible precision (KHR_mesh_quantization; Three.js reads it natively).
  quantize({ quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 14, quantizeColor: 8, quantizeGeneric: 12 }),
);
// 4. Geometry compression (EXT_meshopt_compression; Three's MeshoptDecoder).
if (flag !== "--no-meshopt") await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
await io.write(output, doc);
console.log(output, (statSync(output).size / 1e6).toFixed(1), "MB");
