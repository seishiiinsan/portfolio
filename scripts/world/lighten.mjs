// Allège la version mobile de la rue : node lighten.mjs <entrée.glb> <sortie.glb> <dossier node_modules de gltf-transform>
// Seules les pièces courbes et menues sont simplifiées. Les murs gardent leurs sommets, qui portent la lumière cuite.
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const [, , from, to, modules] = process.argv;
const require = createRequire(join(resolve(modules), "x.js"));
const { NodeIO } = require("@gltf-transform/core");
const { ALL_EXTENSIONS } = require("@gltf-transform/extensions");
const { weldPrimitive, simplifyPrimitive } = require("@gltf-transform/functions");
const { MeshoptSimplifier } = require("meshoptimizer");

/** Part de triangles gardée, par matériau. */
const KEEP = {
  lantern: 0.3, alu: 0.5, metal_dark: 0.5, white: 0.55, rubber: 0.35, cable: 0.4, pipe: 0.4, bike: 0.4, chrome: 0.4,
  kawara: 0.45, awning: 0.4, vending: 0.45, shutter: 0.5, cone: 0.4, arch: 0.5, bulb: 0.4, terracotta: 0.5,
};

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(from);
const count = () => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
const before = count();
for (const mesh of doc.getRoot().listMeshes())
  for (const p of mesh.listPrimitives()) {
    const ratio = KEEP[p.getMaterial()?.getName()];
    if (!ratio) continue;
    weldPrimitive(p);
    // L'écart est relatif à la rue entière, longue de 130 m : environ 1 cm.
    simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error: 0.00008, lockBorder: false });
  }
console.log(`${before} -> ${count()} triangles`);
await io.write(to, doc);
