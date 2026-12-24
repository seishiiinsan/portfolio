"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { stroll, stroller, type Stroller } from "@/lib/crowd";
import { curveSlope, curveX } from "@/lib/street";
import { world } from "@/lib/world";
import { FIGURE_LIGHT, FOG_GLSL, OUT, uniforms } from "./figure";
import { useGlb } from "./load";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL } from "./pulse";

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
      uniform sampler2D tMap; uniform vec3 uCloth;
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
        bool canopy = vK.g > 0.75, screen = vK.g > 0.25 && vK.g < 0.75;
        vec3 base = tex.rgb * mix( vec3( 0.8 ), uCloth, vK.b );
        float axis = 5.0 * sin( -vP.z / 24.0 );
        // On passe d'une enseigne à l'autre : la lumière monte et descend, plus chaude ou plus froide.
        float near = 0.5 + 0.5 * sin( vP.z * 0.83 + 1.3 * sin( vP.z * 0.31 ) );
        vec3 l = street( n, v, vP.x - axis ) * mix( vec3( 1.12, 1.16, 1.36 ), vec3( 1.85, 1.68, 1.45 ), near ) * dawn( vP.z );
        float shade = canopy ? 1.0 : mix( 0.3, 1.0, vK.r );
        vec3 c = base * l * shade;
        float rim = pow( 1.0 - abs( dot( n, v ) ), 3.5 );
        c += rim * l * shade * ( canopy ? 0.2 : 0.05 + 0.12 * vK.b );
        if ( canopy ) c += base * vec3( 0.32, 0.27, 0.3 ) * dawn( vP.z ); // la toile laisse passer un peu de lumière
        if ( screen ) c = base * 1.5;
        gl_FragColor = vec4( mix( c, HAZE, veil( dist ) ), 1.0 );
        ${OUT}`,
  });
}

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
      fragmentShader: "varying vec2 vQ; void main() { float d = 1.0 - min( length( vQ ), 1.0 ); gl_FragColor = vec4( vec3( 0.0 ), 0.62 * d * d ); }",
    }),
  );
}

type Walker = Stroller & {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  action: THREE.AnimationAction;
  /** Durée d'un cycle de marche dans le fichier. */
  length: number;
};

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
      dark.scale.set(0.95, 1, 0.95);
      dark.position.y = 0.012;
      dark.layers.set(DETAIL_LAYER);
      root.add(dark);
      group.add(root);
      const mixer = new THREE.AnimationMixer(root);
      const clip = gltf.animations.find((a) => a.name === who)!;
      const action = mixer.clipAction(clip).play();
      return { root, mixer, action, length: clip.duration, ...stroller(i, root.userData.stride as number) };
    });
    return { group, walkers };
  }, [gltf, lite, dry]);
  useEffect(
    () => () => {
      for (const w of walkers) {
        w.mixer.stopAllAction();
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
    for (const w of walkers) {
      w.root.visible = w.s - me > -5;
      if (!w.root.visible) continue;
      const slope = curveSlope(w.s);
      const n = Math.hypot(1, slope);
      w.root.position.set(curveX(w.s) + w.u / n, 0, -(w.s - (w.u * slope) / n));
      // Le corps regarde où il va ; le modèle marche vers +z, donc vers le visiteur.
      w.root.rotation.y = w.angle - Math.atan(slope);
      w.action.time = ((w.walked / w.stride) % 1) * w.length;
      w.mixer.update(0);
    }
  });
  return <primitive object={group} />;
}
