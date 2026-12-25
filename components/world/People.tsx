"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { stroll, stroller, type Stroller } from "@/lib/crowd";
import { now } from "@/lib/hour";
import { cue, say } from "@/lib/surprise";
import { getVisit } from "@/lib/visit";
import { curveSlope, curveX } from "@/lib/street";
import { world } from "@/lib/world";
import { FIGURE_LIGHT, FOG_GLSL, OUT, uniforms } from "./figure";
import { useGlb } from "./load";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, splash } from "./pulse";
import { touchable } from "./touch";

type Look = { who: string; cloth?: [number, number, number] };
/** Qui se promène, dans quelle teinte. Les premiers sont ceux de la version mobile. */
const WET: Look[] = [
  { who: "tailleur" },
  { who: "veste" },
  { who: "costume" },
  { who: "pull" },
  { who: "ancien" },
  { who: "veste", cloth: [0.62, 0.5, 0.42] },
  { who: "costume", cloth: [1.5, 1.35, 1.0] },
  { who: "pull", cloth: [1.0, 0.42, 0.38] },
];
/** Par temps sec, sans les porteurs de parapluie. */
const DRY: Look[] = [
  { who: "pull" },
  { who: "veste" },
  { who: "ancien" },
  { who: "pull", cloth: [1.0, 0.42, 0.38] },
  { who: "veste", cloth: [0.62, 0.5, 0.42] },
  { who: "ancien", cloth: [2.4, 1.5, 1.1] },
  { who: "pull", cloth: [0.4, 0.55, 0.75] },
  { who: "veste", cloth: [1.5, 1.3, 1.25] },
];

function clothing(map: THREE.Texture, cloth: [number, number, number]) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms(), tMap: { value: map }, uCloth: { value: new THREE.Vector3(...cloth) } },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      #include <skinning_pars_vertex>
      attribute vec4 color;
      varying vec3 vN, vP, vK; varying vec2 vUv;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 w = modelMatrix * vec4( transformed, 1.0 );
        vP = w.xyz;
        vN = normalize( mat3( modelMatrix ) * objectNormal );
        vUv = uv;
        vK = color.rgb; // occultation, nature, vêtement
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tMap; uniform vec3 uCloth; uniform float uWet;
      varying vec3 vN, vP, vK; varying vec2 vUv;
      ${PULSE_GLSL}
      ${FOG_GLSL}
      ${FIGURE_LIGHT}
      void main() {
        vec4 tex = texture2D( tMap, vUv );
        if ( tex.a < 0.42 ) discard;
        vec3 v = cameraPosition - vP;
        float dist = length( v );
        v /= dist;
        vec3 n = normalize( vN );
        if ( ! gl_FrontFacing ) n = -n;
        // La matière est écrite dans les sommets : peau 0,2, poil 0,35, écran 0,5, œil 0,7, toile 1.
        float k = vK.g;
        bool canopy = k > 0.85, eye = k > 0.6 && ! canopy, screen = k > 0.43 && k < 0.6, hair = k > 0.28 && k <= 0.43, skin = k > 0.1 && k <= 0.28;
        bool fabric = vK.b > 0.5;
        vec3 base = tex.rgb * mix( vec3( 0.8 ), uCloth, vK.b );
        // Relief tiré de la texture : mailles, plis et coutures accrochent la lumière quand on est tout près.
        float close = smoothstep( 9.0, 2.5, dist );
        if ( close > 0.0 && ! screen && ! eye ) {
          float h = dot( texture2D( tMap, vUv, -0.5 ).rgb, vec3( 0.333 ) );
          h = sqrt( h ) * ( skin ? 0.0028 : hair ? 0.008 : 0.015 );
          vec3 dx = dFdx( vP ), dy = dFdy( vP );
          vec3 a = cross( dy, n ), b = cross( n, dx );
          float det = dot( dx, a );
          vec3 slope = sign( det ) * ( dFdx( h ) * a + dFdy( h ) * b );
          vec3 bent = normalize( abs( det ) * n - slope * close );
          n = dot( bent, bent ) > 0.5 ? bent : n;
        }
        // Sinon, un grain de tissage que la texture n'a pas.
        if ( fabric ) n = normalize( n + 0.05 * close * vec3( sin( vUv.x * 2600.0 ), sin( vUv.y * 2600.0 ), 0.0 ) );
        float axis = 5.0 * sin( -vP.z / 24.0 );
        float u = vP.x - axis;
        // On passe d'une enseigne à l'autre : la lumière monte et descend, plus chaude ou plus froide.
        float near = 0.5 + 0.5 * sin( vP.z * 0.83 + 1.3 * sin( vP.z * 0.31 ) );
        vec3 tint = mix( vec3( 1.12, 1.16, 1.36 ), vec3( 1.85, 1.68, 1.45 ), near ) * dawn( vP.z );
        vec3 l = street( n, v, u ) * tint * 0.86;
        // Une vitrine toute proche, d'un côté puis de l'autre, sculpte le corps.
        vec2 keys = pow( 0.5 + 0.5 * sin( vec2( vP.z * 0.62, vP.z * 0.53 + 2.4 ) ), vec2( 1.5 ) ) * dawn( vP.z ) * mix( 1.0, 0.25, clamp( ( uBoost - 1.0 ) / 1.4, 0.0, 1.0 ) );
        l += vec3( 2.1, 1.45, 0.85 ) * keys.x * pow( max( dot( n, normalize( vec3( -1.0, 0.25, 0.5 ) ) ), 0.0 ), 1.4 );
        l += vec3( 1.5, 1.45, 1.75 ) * keys.y * pow( max( dot( n, normalize( vec3( 1.0, 0.3, 0.4 ) ) ), 0.0 ), 1.4 );
        float shade = canopy ? 1.0 : mix( 0.24, 1.0, vK.r );
        // Les jambes voient moins de ciel que les épaules, et le sol leur renvoie peu.
        if ( ! canopy ) shade *= mix( 0.62, 1.0, smoothstep( 0.0, 1.15, vP.y + 0.25 * n.y ) );
        float facing = max( dot( n, v ), 0.0 );
        vec3 c;
        // Reflet des vitrines de part et d'autre, sur ce qui brille un peu.
        vec3 halfL = normalize( v + vec3( 0.9, 0.35, 0.1 ) ), halfR = normalize( v + vec3( -0.9, 0.35, 0.1 ) );
        vec3 top = normalize( v + vec3( 0.0, 1.0, 0.25 ) );
        if ( skin ) {
          // La lumière diffuse sous la peau : l'ombre y rougit, et rien n'y brûle.
          vec3 soft = street( normalize( n + 0.55 * v ), v, u ) * tint * 0.9;
          vec3 under = mix( l, soft, vec3( 0.75, 0.42, 0.28 ) );
          c = base * under * mix( vec3( shade ), vec3( 1.0, 0.72, 0.62 ), 0.18 * ( 1.0 - shade ) );
          c = c / ( 1.0 + 0.55 * dot( c, vec3( 0.333 ) ) );
          float shine = pow( max( dot( n, halfL ), 0.0 ), 26.0 ) + pow( max( dot( n, halfR ), 0.0 ), 26.0 ) + 0.8 * pow( max( dot( n, top ), 0.0 ), 34.0 );
          c += min( l, vec3( 1.6 ) ) * shade * shine * 0.055;
          c += pow( 1.0 - facing, 4.0 ) * min( l, vec3( 1.5 ) ) * shade * 0.07;
        } else if ( hair ) {
          // Mèches : le reflet s'étire en anneau autour de la tête.
          float strand = dot( tex.rgb, vec3( 0.333 ) );
          float ring = pow( max( 1.0 - abs( dot( normalize( vec3( 0.0, 1.0, 0.0 ) - n * n.y ), top ) - 0.12 ), 0.0 ), 14.0 );
          c = base * l * shade * 0.9 + min( l, vec3( 1.6 ) ) * shade * ring * ( 0.02 + 0.32 * strand );
        } else if ( eye ) {
          c = base * min( l, vec3( 1.2 ) ) * 0.72;
          c += vec3( 0.9, 0.85, 0.8 ) * pow( max( dot( n, top ), 0.0 ), 180.0 ) * dawn( vP.z );
        } else if ( canopy ) {
          c = base * l * 0.9 + pow( 1.0 - facing, 3.5 ) * l * 0.07;
          c += base * vec3( 0.32, 0.27, 0.3 ) * dawn( vP.z ); // la toile laisse passer un peu de lumière
          c += l * uWet * pow( max( dot( n, top ), 0.0 ), 90.0 ) * 0.16;
        } else if ( screen ) {
          c = base * 1.5;
        } else {
          // Tissu : duvet qui s'éclaire en lumière rasante ; cuir des chaussures : reflets nets.
          c = base * l * shade;
          c += pow( 1.0 - facing, 3.2 ) * l * shade * ( fabric ? 0.05 + 0.32 * base : vec3( 0.08 ) );
          if ( ! fabric ) c += l * shade * ( pow( max( dot( n, halfL ), 0.0 ), 40.0 ) + pow( max( dot( n, halfR ), 0.0 ), 40.0 ) + pow( max( dot( n, top ), 0.0 ), 30.0 ) ) * 0.12;
        }
        gl_FragColor = vec4( mix( c, HAZE, veil( dist ) ), 1.0 );
        ${OUT}`,
  });
}

/** Les noms se répètent d'un passant à l'autre : le chargeur les a numérotés. */
const bone = (root: THREE.Object3D, name: string) => {
  let found: THREE.Object3D | undefined;
  root.traverse((o) => void (!found && new RegExp(`^${name}(_\\d+)?$`).test(o.name) && (found = o)));
  return found!;
};

/** Ombre douce sous les pieds : sans elle, on flotte. */
function shadow() {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: "varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }",
      fragmentShader: "uniform float uDark; varying vec2 vQ; void main() { float d = 1.0 - min( length( vQ ), 1.0 ); gl_FragColor = vec4( vec3( 0.0 ), uDark * d * d ); }",
      uniforms: { uDark: { value: 0.62 } },
    }),
  );
}

type Walker = Stroller & {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  action: THREE.AnimationAction;
  /** Durée d'un cycle de marche dans le fichier. */
  length: number;
  manners: Manners;
  /** Chaque pied et son ombre, qui se resserre quand il se pose. */
  feet: { bone: THREE.Object3D; dark: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> }[];
};

/** Ce que chacun fait en croisant le visiteur : tous regardent, certains s'inclinent, d'autres font signe. */
type Manners = {
  bones: Record<"spine_02" | "neck_01" | "head" | "upperarm_r" | "lowerarm_r" | "hand_r", THREE.Object3D>;
  /** Pose de la marche, à rendre avant l'image suivante : sinon les gestes s'accumuleraient. */
  rest: Map<THREE.Object3D, THREE.Quaternion>;
  gesture: "salut" | "main";
  look: number;
  turn: number;
  tilt: number;
  /** Secondes écoulées du geste en cours, -1 sinon, et délai avant de resaluer. */
  since: number;
  again: number;
  foot: number;
};
const BONES = ["spine_02", "neck_01", "head", "upperarm_r", "lowerarm_r", "hand_r"] as const;
/** Mains prises par un parapluie : on salue de la tête. */
const BUSY = new Set(["tailleur", "costume"]);
const EVENING = ["Bonsoir !", "Konbanwa !", "Belle soirée à vous", "Bonne promenade !"];
const DAY = ["Bonjour !", "Konnichiwa !", "Belle journée à vous", "Bonne promenade !"];
const LASTS = { salut: 1.7, main: 2.3 };

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const body = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const ease = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Tourne un os autour d'un axe du corps, quel que soit son propre repère. */
function twist(bone: THREE.Object3D, axis: THREE.Vector3, angle: number) {
  q1.setFromAxisAngle(v1.copy(axis).applyQuaternion(body), angle);
  bone.parent!.getWorldQuaternion(q2);
  bone.quaternion.premultiply(q2.clone().invert().multiply(q1).multiply(q2));
}
/** Amène un os vers une direction du corps. */
function aim(bone: THREE.Object3D, child: THREE.Object3D, to: THREE.Vector3, amount: number) {
  bone.getWorldPosition(v1);
  child.getWorldPosition(v2).sub(v1).normalize();
  q1.identity().slerp(new THREE.Quaternion().setFromUnitVectors(v2, to.clone().normalize().applyQuaternion(body)), amount);
  bone.parent!.getWorldQuaternion(q2);
  bone.quaternion.premultiply(q2.clone().invert().multiply(q1).multiply(q2));
}

function greet(w: Walker, me: number, dt: number) {
  const m = w.manners;
  const dx = world.x - w.root.position.x;
  const dz = world.z - w.root.position.z;
  const d = Math.hypot(dx, dz);
  const a = Math.atan2(dx, dz) - w.root.rotation.y;
  const angle = Math.atan2(Math.sin(a), Math.cos(a));
  const free = !getVisit();
  // On remarque qui vient en face ; de dos, on ne jette un œil que tout près.
  const notice = free && w.s - me > 0.3 && d < (Math.abs(angle) < 1.5 ? 8.5 : 2.6) && Math.abs(angle) < 2.3;
  m.look += ((notice ? 1 : 0) - m.look) * (1 - Math.exp(-dt * 3.2));
  m.turn += (THREE.MathUtils.clamp(angle, -1.15, 1.15) - m.turn) * (1 - Math.exp(-dt * 5));
  m.tilt += (THREE.MathUtils.clamp((1.55 - world.eye) / Math.max(d, 1), -0.2, 0.2) - m.tilt) * (1 - Math.exp(-dt * 5));
  m.again -= dt;
  if (m.since < 0 && notice && m.again <= 0 && d < 4.6 && Math.abs(angle) < 1.1) hail(w);
  if (m.since >= 0 && (m.since += dt) > LASTS[m.gesture]) m.since = -1;
  if (m.look < 0.01 && m.since < 0) return;

  const { bones } = m;
  for (const b of BONES) {
    let kept = m.rest.get(bones[b]);
    if (!kept) m.rest.set(bones[b], (kept = new THREE.Quaternion()));
    kept.copy(bones[b].quaternion);
  }
  w.root.updateMatrixWorld();
  w.root.getWorldQuaternion(body);
  if (m.since >= 0 && m.gesture === "salut") {
    const bow = ease(0, 0.45, m.since) * (1 - ease(0.95, LASTS.salut, m.since));
    twist(bones.spine_02, X, 0.24 * bow);
    twist(bones.neck_01, X, 0.3 * bow);
  }
  if (m.since >= 0 && m.gesture === "main") {
    const up = ease(0, 0.5, m.since) * (1 - ease(1.7, LASTS.main, m.since));
    const swing = Math.sin(m.since * 11) * 0.3 * ease(0.35, 0.6, m.since);
    aim(bones.upperarm_r, bones.lowerarm_r, new THREE.Vector3(-0.55, -0.62, 0.5), up);
    aim(bones.lowerarm_r, bones.hand_r, new THREE.Vector3(-0.28 + swing, 1, 0.3), up);
  }
  twist(bones.neck_01, Y, m.turn * 0.4 * m.look);
  twist(bones.head, Y, m.turn * 0.6 * m.look);
  twist(bones.head, X, m.tilt * m.look);
}
function hail(w: Walker) {
  w.manners.since = 0;
  w.manners.again = 25;
}

export default function People({ lite, dry }: { lite: boolean; dry: boolean }) {
  const gltf = useGlb(lite ? "/world/people-lite.glb" : "/world/people.glb");
  const { group, walkers } = useMemo(() => {
    const group = new THREE.Group();
    const floor = shadow();
    const cast = (dry ? DRY : WET).slice(0, lite ? 5 : 8);
    const walkers = cast.map(({ who, cloth }, i): Walker => {
      const root = clone(gltf.scene.getObjectByName(`${who}-rig`)!);
      root.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isSkinnedMesh) return;
        m.material = clothing((m.material as THREE.MeshStandardMaterial).map!, cloth ?? [1, 1, 1]);
        m.frustumCulled = false; // la boîte englobante ignore la pose
        if (lite) m.layers.set(DETAIL_LAYER);
      });
      const dark = floor.clone();
      dark.scale.set(1.15, 1, 1.15);
      dark.position.y = 0.012;
      dark.layers.set(DETAIL_LAYER);
      root.add(dark);
      const feet = ["foot_l", "foot_r"].map((name) => {
        const dark = shadow();
        dark.position.y = 0.014;
        dark.layers.set(DETAIL_LAYER);
        root.add(dark);
        return { bone: bone(root, name), dark };
      });
      group.add(root);
      const mixer = new THREE.AnimationMixer(root);
      const clip = gltf.animations.find((a) => a.name === who)!;
      const action = mixer.clipAction(clip).play();
      const manners: Manners = {
        bones: Object.fromEntries(BONES.map((b) => [b, bone(root, b)])) as Manners["bones"],
        rest: new Map(), gesture: BUSY.has(who) || i % 2 ? "salut" : "main", look: 0, turn: 0, tilt: 0, since: -1, again: 0, foot: 0,
      };
      return { root, mixer, action, length: clip.duration, manners, feet, ...stroller(i, root.userData.stride as number) };
    });
    return { group, walkers };
  }, [gltf, lite, dry]);
  const hits = useRef<(THREE.Group | null)[]>([]);
  useEffect(
    () => () => {
      for (const w of walkers) {
        w.mixer.stopAllAction();
        for (const { dark } of w.feet) {
          dark.geometry.dispose();
          dark.material.dispose();
        }
        w.root.traverse((o) => {
          const m = o as THREE.SkinnedMesh;
          if (m.isSkinnedMesh) {
            (m.material as THREE.Material).dispose();
            m.skeleton.dispose();
          }
        });
      }
    },
    [walkers],
  );

  useFrame((_, delta) => {
    const me = -world.z;
    if (!world.reduced) stroll(walkers, Math.min(delta, 0.1), me, world.x - curveX(me), world.inside > 0.1);
    const dt = Math.min(delta, 0.1);
    for (const [i, w] of walkers.entries()) {
      w.root.visible = w.s - me > -5;
      if (hits.current[i]) hits.current[i]!.visible = w.root.visible;
      if (!w.root.visible) continue;
      const slope = curveSlope(w.s);
      const n = Math.hypot(1, slope);
      w.root.position.set(curveX(w.s) + w.u / n, 0, -(w.s - (w.u * slope) / n));
      // Le corps regarde où il va ; le modèle marche vers +z, donc vers le visiteur.
      w.root.rotation.y = w.angle - Math.atan(slope);
      w.action.time = ((w.walked / w.stride) % 1) * w.length;
      for (const [bone, q] of w.manners.rest) bone.quaternion.copy(q);
      w.manners.rest.clear();
      w.mixer.update(0);
      if (hits.current[i]) hits.current[i]!.position.copy(w.root.position);
      w.root.updateMatrixWorld();
      for (const { bone, dark } of w.feet) {
        w.root.worldToLocal(bone.getWorldPosition(v1));
        const lift = THREE.MathUtils.clamp((v1.y - 0.09) / 0.2, 0, 1);
        dark.position.set(v1.x, 0.014, v1.z + 0.07);
        dark.scale.set(0.24 + 0.2 * lift, 1, 0.42 + 0.2 * lift);
        dark.material.uniforms.uDark.value = 0.8 * (1 - lift) ** 1.5;
      }
      if (world.reduced) continue;
      if (w.s - me < 12) greet(w, me, dt);
      // Ses pas rident les flaques et s'entendent quand il est proche.
      const foot = Math.floor((w.walked / w.stride) * 2);
      if (foot !== w.manners.foot) {
        w.manners.foot = foot;
        const near = Math.abs(w.s - me);
        if (near < 11) splash(w.root.position.x, w.root.position.z, 0.5, true);
        if (near < 9) cue("pas", { x: w.root.position.x, z: w.root.position.z });
      }
    }
  });
  return (
    <>
      <primitive object={group} />
      {walkers.map((w, i) => (
        <group key={i} ref={(o) => void (hits.current[i] = o)}>
          <mesh
            visible={false}
            position={[0, 0.88, 0]}
            {...touchable(() => {
              hail(w);
              say((now().day > 0.5 ? DAY : EVENING)[i % 4]);
            }, 9)}
          >
            <cylinderGeometry args={[0.34, 0.34, 1.75, 8]} />
          </mesh>
        </group>
      ))}
    </>
  );
}
