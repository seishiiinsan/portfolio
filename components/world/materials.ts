import * as THREE from "three";
import { ALLEY, ALLEY_GLSL } from "@/lib/alley";
import { BAKED_RANGE } from "@/lib/street";
import { LINE } from "@/lib/train";
import { BREEZE, PULSE_GLSL, SNOW_GLSL, TRAIN_GLSL, feed, seatLamps, swayProject } from "./pulse";

/** Relève l'éclairage cuit à l'exposition choisie pour l'image. */
export const BAKED_GAIN = 1.9;
/** Calque des petits objets : visibles à l'image, absents du reflet pour alléger le rendu. */
export const DETAIL_LAYER = 1;

/** Luminance visible des surfaces émissives (celle de la cuisson est réglée dans build.py). */
const GLOW: Record<string, number> = {
  sign: 1.55, window: 1.05, lantern: 2.1, tube: 4.5, tube_warm: 4.2, lamp: 9, tower: 0.42, neon_pink: 1, beacon: 4, bulb: 5, spot: 7,
};
/** Matériaux du garni des boutiques (shops.glb). */
const SHOP = new Set(["scan", "scan_leaf", "books", "paper", "vinyl", "soil", "terracotta", "backdrop"]);
const GLOW_COLOR: Record<string, [number, number, number]> = {
  tube: [0.9, 0.96, 1], tube_warm: [1, 0.72, 0.42], lamp: [1, 0.86, 0.66], neon_pink: [5.5, 0.9, 1.9], beacon: [1, 0.06, 0.04], lantern: [1, 0.72, 0.52],
  bulb: [1, 0.74, 0.46], spot: [1, 0.86, 0.68],
};

/** Percées faites après coup dans la rue calculée : le portail où s'engouffre le métro, et l'entrée de la ruelle. */
const GATES = /* glsl */ `
{
  float u = vStreet.x - 5.0 * sin( -vStreet.z / 24.0 );
  if ( u < -3.0 && u > -4.9 && vStreet.y > ${(LINE.rail - 1.1).toFixed(2)} && vStreet.y < ${(LINE.rail + 4.5).toFixed(2)} && abs( vStreet.z + 0.2 * ( u + 3.9 ) + ${(LINE.s - 0.75).toFixed(2)} ) < 2.45 ) discard;
  if ( u > 3.3 && u < 13.0 && vStreet.y < ${ALLEY.top.toFixed(2)} && abs( vStreet.z + ${ALLEY.s.toFixed(2)} ) < 5.0 ) {
    vec2 a = alley( vStreet );
    if ( a.x > ${ALLEY.x0.toFixed(2)} && a.x < ${ALLEY.x1.toFixed(2)} && a.y > -0.2 && a.y < 8.5 ) discard;
  }
}`;

/** Neige posée sur tout ce qui regarde le ciel, dehors et hors des auvents. */
const SNOWFALL = (inside: boolean) => /* glsl */ `
if ( uSnow > 0.0 ) {
  float side = abs( vStreet.x - 5.0 * sin( -vStreet.z / 24.0 ) );
  float out_ = 1.0 - step( 4.05, side ) * step( vStreet.y, 2.74 );
  out_ *= 1.0 - step( 110.0, -vStreet.z ) * step( vStreet.y, 3.0 ); // le bar qui ferme la rue
  float open_ = 1.0 - 0.8 * step( 3.1, side ) * step( vStreet.y, 2.25 );
  ${inside ? `vec2 a = alley( vStreet );
  // Dans la ruelle, seule la cour reçoit la neige ; elle épargne le pied des toits.
  out_ = step( ${ALLEY.court.toFixed(1)}, a.y ) * step( a.y, 60.0 ); open_ = 0.85;
  if ( a.y < 0.0 && vStreet.y > 2.5 ) out_ = 1.0;` : ""}
  float up = inverseTransformDirection( normal, viewMatrix ).y;
  float edge = 0.18 * ( snowNoise( vStreet.xz * 9.0 ) - 0.5 );
  float snow = uSnow * out_ * open_ * smoothstep( 0.5, 0.78, up + edge );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.84, 0.93 ), snow );
  roughnessFactor = mix( roughnessFactor, 0.9, snow );
  metalnessFactor *= 1.0 - snow;
}`;

/**
 * Usure des façades : crasse au pied des murs, coulures de pluie, taches, poussière sur ce qui
 * regarde le ciel. Rien n'est répété, tout vient de la place du point dans la rue.
 */
type Wear = { grime: number; rust?: number };
const WEAR: Record<string, Wear> = {
  concrete: { grime: 1 }, concrete_dark: { grime: 0.8 }, plaster: { grime: 1 }, corrugated: { grime: 0.9, rust: 0.8 },
  brick: { grime: 0.6 }, tile_white: { grime: 0.75 }, tile_brown: { grime: 0.5 }, tile_grey: { grime: 0.6 }, mosaic: { grime: 0.6 },
  shutter: { grime: 0.9, rust: 0.7 }, metal_dark: { grime: 0.6, rust: 0.45 }, alu: { grime: 0.5 }, pipe: { grime: 1, rust: 0.25 }, white: { grime: 0.8, rust: 0.3 },
  awning: { grime: 0.9, rust: 0.35 }, kawara: { grime: 0.8 }, wood: { grime: 0.6 }, misc: { grime: 0.7, rust: 0.4 }, kit: { grime: 0.3 },
  arch: { grime: 0.45, rust: 0.4 }, terrazzo: { grime: 0.5 }, pavement: { grime: 0.5 },
};
const WEATHERING = ({ grime, rust = 0 }: Wear, alley: boolean) => /* glsl */ `
float worn = 0.0;
{
  float away = distance( vStreet, cameraPosition );
  float out_ = ${alley ? "0.8" : "1.0 - step( 4.12, abs( vStreet.x - 5.0 * sin( -vStreet.z / 24.0 ) ) ) * step( vStreet.y, 2.74 )"};
  vec3 face = normalize( cross( dFdx( vStreet ), dFdy( vStreet ) ) );
  float wall = 1.0 - smoothstep( 0.35, 0.7, abs( face.y ) );
  // Abscisse le long du mur, quelle que soit son orientation.
  float t = vStreet.z * 1.0 + vStreet.x * 1.7;
  float broad = snowNoise( vec2( t * 0.55, vStreet.y * 0.42 + 7.0 ) );
  float patchy = snowNoise( vec2( t * 2.3 + 11.0, vStreet.y * 1.7 ) );
  float fine = mix( 0.5, snowNoise( vec2( t, vStreet.y ) * 34.0 ), smoothstep( 26.0, 8.0, away ) );
  // Coulures : de longs traits verticaux, plus serrés par endroits.
  float run = snowNoise( vec2( t * 9.0, vStreet.y * 0.33 ) ) * 0.6 + snowNoise( vec2( t * 27.0, vStreet.y * 0.7 + 3.0 ) ) * 0.4;
  run = smoothstep( 0.5, 0.86, run ) * smoothstep( 0.25, 0.7, broad ) * wall;
  float foot = exp( -max( vStreet.y, 0.0 ) * 3.4 ) * ( 0.45 + 0.9 * patchy );
  float stain = smoothstep( 0.42, 0.85, broad * 0.6 + patchy * 0.3 + fine * 0.18 );
  worn = clamp( ( 0.62 * run + 0.75 * foot + 0.42 * stain ) * ${grime.toFixed(2)} * out_, 0.0, 0.85 );
  vec3 dirt = diffuseColor.rgb * vec3( 0.36, 0.33, 0.28 ) + vec3( 0.006, 0.0055, 0.004 );
  diffuseColor.rgb = mix( diffuseColor.rgb * mix( vec3( 1.0 ), vec3( 1.06, 1.0, 0.92 ) * ( 0.82 + 0.36 * broad ), out_ ), dirt, worn );
  diffuseColor.rgb *= 1.0 + 0.16 * ( fine - 0.5 ) * out_;
  ${rust ? `float eaten = smoothstep( 0.7, 0.82, patchy * 0.55 + fine * 0.35 + broad * 0.22 + 0.25 * foot ) * ${rust.toFixed(2)} * out_;
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.13, 0.05, 0.022 ) * ( 0.55 + 0.9 * fine ), eaten );
  worn = max( worn, eaten );` : ""}
}`;

/**
 * L'éclairage de la rue est précalculé (Cycles) et stocké par sommet dans COLOR_0,
 * encodé en racine carrée. On l'injecte comme irradiance ; l'environnement ne sert
 * plus qu'aux reflets, atténués là où la lumière n'arrive pas.
 */
function bakedLighting(m: THREE.MeshStandardMaterial, move = "", alley = false) {
  const wear = WEAR[m.name];
  m.onBeforeCompile = (s) => {
    feed(s);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vStreet;\n${move && `uniform float uTime;\n${BREEZE}`}\nattribute vec4 color_1;\nvarying vec3 vDay;`)
      .replace("#include <project_vertex>", `${swayProject(move)}\nvStreet = street.xyz;\nvDay = color_1.rgb;`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vStreet, vDay;\nuniform vec3 uVault, uLow, uHigh, uLamps;\n${PULSE_GLSL}\n${SNOW_GLSL}\n${TRAIN_GLSL}\n${ALLEY_GLSL}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>${alley ? "" : GATES}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${SNOWFALL(alley)}`)
      .replace("#include <color_fragment>", wear ? WEATHERING(wear, alley) : "")
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>${wear ? "\nroughnessFactor = mix( roughnessFactor, 0.94, worn );" : ""}`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>${wear ? "\nmetalnessFactor *= 1.0 - worn;" : ""}`)
      .replace("#include <opaque_fragment>", `${SANITIZE}#include <opaque_fragment>`)
      .replace(
        "#include <lights_fragment_maps>",
        /* glsl */ `
        vec3 baked = vColor.rgb * vColor.rgb * ${(BAKED_RANGE * BAKED_GAIN).toFixed(2)} * rise( vStreet.z );
        // Relief : la lumière vient surtout du milieu de la rue, à hauteur d'enseigne.
        float axis = 5.0 * sin( -vStreet.z / 24.0 );
        vec3 toStreet = normalize( vec3( axis, 3.2, vStreet.z ) - vStreet + vec3( 0.0, 0.0, 1.5 ) );
        // Dans les boutiques, elle tombe du plafond ; on y tasse les hautes lumières, sinon les murs clairs saturent.
        float indoor = ${alley ? `mix( 0.9, 0.45, step( ${ALLEY.court.toFixed(1)}, alley( vStreet ).y ) )` : "step( 4.05, abs( vStreet.x - axis ) ) * step( vStreet.y, 2.74 )"};
        toStreet = normalize( mix( toStreet, vec3( 0.0, 1.0, 0.0 ), 0.7 * indoor ) );
        baked *= mix( 1.0, 0.88 / ( 1.0 + 1.25 * dot( baked, vec3( 0.3333 ) ) ), indoor );
        vec3 L = normalize( ( viewMatrix * vec4( toStreet, 0.0 ) ).xyz );
        float relief = clamp( 1.0 + mix( 1.5, 0.5, indoor ) * ( dot( normal, L ) - dot( nonPerturbedNormal, L ) ), 0.25, 1.9 );
        // Dehors, l'heure du visiteur : la lumière des lampes s'efface, le ciel et le soleil prennent le relais.
        baked *= mix( uLamps, vec3( 1.0 ), indoor );
        vec3 sun = lift( vDay * vDay );
        baked += ( sun.r * uVault + sun.g * uLow + sun.b * uHigh ) * ( 1.0 - 0.45 * indoor );
        // Un feu d'artifice éclaire d'en haut ce qui est dehors.
        baked += uFlash * ( 1.0 - indoor ) * ( 0.35 + 0.65 * max( inverseTransformDirection( normal, viewMatrix ).y, 0.0 ) );
        baked += ( 1.0 - indoor ) * trainLight( vStreet, inverseTransformDirection( normal, viewMatrix ) );
        irradiance += baked * relief * PI;
        float lit = clamp( dot( baked, vec3( 0.4 ) ) * 3.0 + 0.12, 0.0, 1.0 );
        #if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
          vec3 env = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * lit;
          // L'environnement est celui de la rue : dans une boutique, on n'en garde que des reflets discrets.
          radiance += mix( env, min( env, vec3( 0.12 ) ), indoor );
        #endif
        `,
      );
  };
  m.customProgramCacheKey = () => `baked${alley}${move}${wear ? `${wear.grime}/${wear.rust ?? 0}` : ""}`;
}

/** Rideau d'entrée : tenu par sa tringle à 2,15 m, il flotte par le bas. */
const NOREN = "float low = clamp( ( 2.15 - street.y ) / 0.65, 0.0, 1.0 ); street.x += low * low * 0.075 * breeze( street.x * 1.1 + street.z * 3.1 ); street.y += low * low * 0.006;";
/** Lanterne : elle pend à son fil. Dans l'atlas, v donne la hauteur sur le papier. */
const LANTERN = "float low = fract( uv.y * 4.0 ); float a = breeze( aSeat.y * 40.0 ) * ( 0.012 + 0.035 * low ); street.xz += a * vec2( 1.0, 0.45 );";

/** Le papier d'une lanterne ou la toile d'un store : vif en face de l'ampoule, plus sourd sur les bords. */
const PAPER = /* glsl */ `{
  float facing = clamp( dot( normalize( vFace ), normalize( cameraPosition - vStreet ) ), 0.0, 1.0 );
  outgoingLight *= mix( vec3( 0.34, 0.2, 0.16 ), vec3( 1.12 ), pow( facing, 0.8 ) );
}
`;

/** Au loin, les immeubles ne sont la nuit que des fenêtres ; de jour, leur béton prend la lumière du ciel. */
const TOWER = "outgoingLight += uVault * vec3( 0.2, 0.21, 0.23 ) * ( 0.75 + 0.5 * smoothstep( 0.02, 0.2, diffuseColor.g ) );\n";
/** Surface lumineuse : couleur pure, qui s'allume avec la rue et fatigue parfois. */
function lamp(m: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial, move = "", alley = false) {
  const kind = m.name === "window" || m.name === "tower" ? "y" : m.name === "lamp" ? "z" : "x";
  const paper = m.name === "lantern";
  m.onBeforeCompile = (s) => {
    feed(s);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\nattribute vec2 aSeat;\nvarying float vPower;\nvarying vec3 vStreet;${paper ? "\nvarying vec3 vFace;" : ""}\nuniform vec3 uGlow;\n${PULSE_GLSL}\n${BREEZE}`)
      .replace("#include <project_vertex>", `${swayProject(move)}\nvPower = power( aSeat ) * greet( aSeat.x ) * uGlow.${kind};\nvStreet = street.xyz;${paper ? "\nvFace = mat3( modelMatrix ) * normal;" : ""}`);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying float vPower;\nvarying vec3 vStreet;${paper ? "\nvarying vec3 vFace;" : ""}\nuniform vec3 uVault;\n${ALLEY_GLSL}`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>${alley ? "" : GATES}`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vPower;")
      .replace("#include <opaque_fragment>", `${"emissive" in m ? "" : `outgoingLight *= vPower;\n${m.name === "tower" ? TOWER : paper ? PAPER : ""}`}${SANITIZE}#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `lamp${alley}${kind}${m.name === "tower"}${paper}${move}`;
  return m;
}

/** Un seul pixel NaN contaminerait les mipmaps du reflet et du halo : on le neutralise. */
export const SANITIZE = "if ( ! ( dot( outgoingLight, vec3( 1.0 ) ) < 1.0e4 ) ) outgoingLight = vec3( 0.0 );\n";

function sanitized(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace("#include <opaque_fragment>", `${SANITIZE}#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => "sanitized";
  return m;
}

/** Matériau d'une surface lumineuse, d'après son nom dans le GLB. */
function glowing(name: string, map: THREE.Texture | null, alley = false) {
  if (name === "window")
    return lamp(new THREE.MeshStandardMaterial({
      name, color: 0x050608, roughness: 0.06, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: GLOW.window, envMapIntensity: 1.1,
    }), "", alley);
  const c = GLOW_COLOR[name] ?? [1, 1, 1];
  return lamp(new THREE.MeshBasicMaterial({ name, map, color: new THREE.Color(...c).multiplyScalar(GLOW[name]) }), name === "lantern" ? LANTERN : "", alley);
}

/**
 * Habille la ruelle, livrée sans texture, avec les matériaux d'un autre fichier déjà préparé.
 * Ce qui n'y trouve pas son matériau reste caché ; renvoie vrai quand tout est habillé.
 */
export function dressAlley(root: THREE.Object3D, from: THREE.Object3D) {
  const wardrobe = new Map<string, THREE.MeshStandardMaterial>();
  from.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m && !wardrobe.has(m.name)) wardrobe.set(m.name, m);
  });
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.dressed) return;
    const { name } = mesh.material as THREE.Material;
    const src = wardrobe.get(name);
    mesh.visible = !!src;
    if (!src) return;
    mesh.userData.dressed = true;
    if (name in GLOW) {
      seatLamps(mesh);
      mesh.material = glowing(name, src.map ?? src.emissiveMap ?? null, true);
    } else if (name === "chrome") mesh.material = src;
    else {
      const m = (mesh.material = src.clone());
      m.vertexColors = true;
      bakedLighting(m, name === "noren" ? NOREN : "", true);
    }
    mesh.matrixAutoUpdate = false;
    mesh.layers.set(DETAIL_LAYER);
  });
}

export function prepareStreet(root: THREE.Object3D, anisotropy: number) {
  if (root.userData.prepared) return; // le GLB est mis en cache entre deux montages
  root.userData.prepared = true;
  const done = new Set<THREE.Material>(); // un matériau sert à plusieurs morceaux de rue
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material as THREE.MeshStandardMaterial;
    const name = src.name;
    if (src.map) src.map.anisotropy = anisotropy;
    if (src.normalMap) src.normalMap.anisotropy = anisotropy;
    if (name === "ground") {
      mesh.visible = false;
    } else if (name in GLOW) {
      seatLamps(mesh);
      mesh.material = glowing(name, src.map);
    } else if (name === "chrome") {
      src.roughness = 0.04;
      sanitized(src);
    } else if (!done.has(src)) {
      done.add(src);
      if (name === "vending") src.emissiveIntensity = 1.25;
      if (src.normalMap) src.normalScale.setScalar(name.startsWith("kit") ? 1 : 1.5);
      if (src.aoMap) src.aoMapIntensity = 0.9;
      // Dehors, tout est humide : un peu plus lisse que la matière sèche.
      if (src.map && !SHOP.has(name)) src.roughness *= 0.82;
      if (name === "scan" || name === "kit") src.metalness = 0.3; // sans reflet fidèle de la pièce, un métal pur paraîtrait noir
      if (name === "vinyl") src.depthWrite = false;
      src.vertexColors = true;
      bakedLighting(src, name === "noren" ? NOREN : "");
    }
    mesh.matrixAutoUpdate = false;
    if (name === "vinyl") mesh.renderOrder = 1; // avant la vitre qui le recouvre
    if (name.startsWith("kit") || SHOP.has(name) || name === "cable" || name === "rubber" || name === "bike") mesh.layers.set(DETAIL_LAYER);
  });
}
