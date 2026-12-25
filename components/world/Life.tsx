"use client";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ALLEY_GLSL } from "@/lib/alley";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { curveSlope, curveX, panes } from "@/lib/street";
import { getSeason, type SeasonId } from "@/lib/season";
import { onCue, PURR } from "@/lib/surprise";
import { enter } from "@/lib/visit";
import { world } from "@/lib/world";
import { draw, FIGURE_LIGHT, FOG_GLSL, OUT, uniforms } from "./figure";
import { headgear } from "./hats";
import { useGlb } from "./load";
import { DETAIL_LAYER } from "./materials";
import People from "./People";
import { touchable } from "./touch";
import { PULSE_GLSL, pulse } from "./pulse";

/** Copie en mètres : les positions compressées du GLB ne supportent pas d'être transformées sur place. */
function unpack(source: THREE.Mesh) {
  source.updateWorldMatrix(true, false);
  const g = source.geometry.clone();
  for (const [name, a] of Object.entries(source.geometry.attributes)) {
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  return g.applyMatrix4(source.matrixWorld);
}

/** Pluie fine : des traits qui tombent dans une boîte accrochée à la caméra. */
function Rain({ count }: { count: number }) {
  const mesh = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute("aDrop", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => draw(i, 3)), 4));
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...uniforms(), uPixel: { value: 0.001 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aDrop; uniform float uPixel; varying float vA, vZ; varying vec2 vQ;
        ${PULSE_GLSL}
        ${ALLEY_GLSL}
        const vec3 BOX = vec3( 9.0, 7.0, 19.0 );
        void main() {
          float speed = 7.0 + 2.5 * aDrop.w;
          vec3 p = aDrop.xyz * BOX + vec3( 0.35, -1.0, 0.12 ) * speed * uTime;
          vec3 o = cameraPosition - vec3( 4.5, 2.6, 17.0 );
          p = o + mod( p - o, BOX );
          float len = 0.13 + 0.1 * aDrop.w;
          vec3 top = p + normalize( vec3( -0.35, 1.0, -0.12 ) ) * len;
          vec3 base = mix( p, top, position.y );
          float dist = distance( base, cameraPosition );
          vec3 side = normalize( cross( top - p, base - cameraPosition ) );
          // Jamais plus fin qu'un pixel : on éclaircit le trait plutôt que de le laisser scintiller.
          float w = max( 0.0016, uPixel * dist * 0.55 );
          base += side * position.x * w;
          float axis = 5.0 * sin( -p.z / 24.0 );
          // Pas de pluie sous les auvents ni collée à l'objectif.
          vA = 0.0016 / w * smoothstep( 1.0, 2.6, dist ) * max( step( abs( p.x - axis ), 3.0 ), inCourt( p ) ) * step( 0.0, p.y );
          vZ = p.z; vQ = position.xy;
          gl_Position = projectionMatrix * viewMatrix * vec4( base, 1.0 );
        }`,
      fragmentShader: /* glsl */ `
        varying float vA, vZ; varying vec2 vQ;
        ${PULSE_GLSL}
        void main() {
          float a = vA * ( 1.0 - vQ.x * vQ.x ) * sin( vQ.y * 3.14159 );
          vec3 c = mix( vec3( 0.75, 0.66, 0.78 ), vec3( 1.0, 0.74, 0.55 ), 0.5 + 0.5 * sin( vZ * 0.8 ) );
          gl_FragColor = vec4( c * dawn( vZ ), a * 0.62 );
          ${OUT}`,
    });
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 4;
    o.layers.set(DETAIL_LAYER);
    return o;
  }, [count]);
  useFrame(({ camera, size }) => {
    mesh.material.uniforms.uPixel.value = (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360)) / size.height;
  });
  useDispose(mesh);
  return <primitive object={mesh} />;
}

function useDispose(mesh: THREE.Mesh) {
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
    [mesh],
  );
}

/** Cuisines ouvertes sur la rue (numéros de vitre) : leur vapeur sort sous l'auvent. */
const KITCHENS = [0, 5, 9, 14, 17, 22];
const PUFFS = 5;

function Steam() {
  const mesh = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const at: number[] = [];
    const seed: number[] = [];
    KITCHENS.forEach((k) => {
      const p = panes[k];
      const [rx, , rz] = p.right;
      const along = p.w / 2 + 0.75; // devant l'entrée, à côté de la vitre
      for (let i = 0; i < PUFFS; i++) {
        at.push(p.center[0] + rx * along - rz * 0.75, 1.9, p.center[2] + rz * along + rx * 0.75, i / PUFFS);
        seed.push(draw(k, i));
      }
    });
    g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(seed), 1));
    g.instanceCount = seed.length;
    const m = new THREE.ShaderMaterial({
      uniforms: uniforms(),
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aAt; attribute float aSeed; varying vec2 vQ; varying float vT, vS, vZ, vD;
        ${PULSE_GLSL}
        void main() {
          float t = fract( uTime * 0.13 + aAt.w );
          vec3 p = aAt.xyz;
          p.y += t * 2.3;
          p.xz += vec2( sin( t * 3.0 + aSeed * 6.0 ), cos( t * 2.4 + aSeed * 9.0 ) ) * 0.22 * t;
          float size = mix( 0.28, 0.95, sqrt( t ) );
          vec4 v = viewMatrix * vec4( p, 1.0 );
          v.xy += position.xy * size;
          vQ = position.xy; vT = t; vS = aSeed; vZ = p.z; vD = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vT, vS, vZ, vD;
        ${PULSE_GLSL}
        ${FOG_GLSL}
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        void main() {
          vec2 q = vQ * 1.5 + vS * 31.0 - vec2( 0.0, uTime * 0.12 );
          q += 0.5 * noise( q * 1.7 + 4.0 );
          float n = noise( q * 1.6 ) * 0.6 + noise( q * 3.7 ) * 0.28 + noise( q * 8.0 ) * 0.12;
          float a = smoothstep( 0.28, 0.85, n + 0.25 - 0.55 * dot( vQ, vQ ) ) * smoothstep( 1.0, 0.45, length( vQ ) );
          a *= smoothstep( 0.0, 0.12, vT ) * pow( 1.0 - vT, 1.4 ) * 0.8 * smoothstep( 1.2, 3.5, vD ) * dawn( vZ );
          vec3 c = mix( vec3( 1.0, 0.7, 0.44 ), vec3( 0.52, 0.45, 0.58 ), smoothstep( 0.0, 0.7, vT ) ) * 0.85;
          gl_FragColor = vec4( mix( c, HAZE, veil( vD ) ), a );
          ${OUT}`,
    });
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 3;
    o.layers.set(DETAIL_LAYER);
    return o;
  }, []);
  useDispose(mesh);
  return <primitive object={mesh} />;
}

/** Le chat du quartier : assis sur l'armoire électrique, à hauteur des lanternes, il respire et suit le visiteur du regard. */
const CAT_SCALE = 1.25;
/** Couches du pelage, moitié moins sur mobile. */
const COAT = 18;
const CAT = { s: 10.15, u: 3.55, y: 1.115 };
const CAT_YAW = -0.85;
/** La tête du scan est déjà un peu tournée. */
const SCAN_TURN = 0.45;

/** Où s'arrêter pour caresser le chat, et où regarder. */
export function catPose() {
  const at = (d: number, y: number) => new THREE.Vector3(curveX(CAT.s) + CAT.u + Math.sin(CAT_YAW) * d, CAT.y + y, -CAT.s + Math.cos(CAT_YAW) * d);
  return { eye: at(0.92, 0.27), center: at(0, 0.15), before: at(1.9, 0.45) };
}

/** Moustaches, plantées de part et d'autre de la truffe. */
function whiskers(skin: THREE.BufferGeometry) {
  const p = skin.getAttribute("position");
  const front = (x: number, y: number) => {
    // Point du museau le plus proche : le maillage y est lâche.
    let z = 0;
    let near = Infinity;
    for (let i = 0; i < p.count; i++) {
      const d = Math.hypot(p.getX(i) - x, p.getY(i) - y);
      if (d < near && p.getZ(i) > 0.06) [near, z] = [d, p.getZ(i)];
    }
    return z;
  };
  const line: number[] = [];
  for (const side of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const x = -0.0064 + side * 0.0105;
      const y = 0.2035 - i * 0.0018;
      const root = new THREE.Vector3(x, y, front(x, y) - 0.03);
      const at = (t: number) => root.clone().add(new THREE.Vector3(side * 0.05 * t, (0.011 - i * 0.007) * t - 0.012 * t * t, 0.012 * t - 0.03 * t * t));
      for (let k = 0; k < 6; k++) line.push(...at(k / 6).multiplyScalar(CAT_SCALE).toArray(), ...at((k + 1) / 6).multiplyScalar(CAT_SCALE).toArray());
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(line, 3));
  const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb8a698, transparent: true, opacity: 0.55 }));
  o.layers.set(DETAIL_LAYER);
  return o;
}

function Cat({ source, season, lite }: { source: THREE.Mesh; season?: SeasonId; lite: boolean }) {
  const mesh = useMemo(() => {
    // Une seule normale par point : la peau ne s'ouvre pas quand il respire.
    const raw = unpack(source);
    for (const name of Object.keys(raw.attributes)) if (name !== "position") raw.deleteAttribute(name);
    const g = mergeVertices(raw, 1e-5);
    g.computeVertexNormals();
    raw.dispose();
    // Le pelage : la même peau redessinée en couches de plus en plus hautes, trouées entre les poils.
    const coat = new THREE.InstancedBufferGeometry();
    coat.setIndex(g.index);
    for (const name of ["position", "normal"]) coat.setAttribute(name, g.getAttribute(name));
    coat.setAttribute("aShell", new THREE.InstancedBufferAttribute(Float32Array.from({ length: COAT }, (_, i) => (i < COAT / 2 ? (2 * i) / (COAT - 2) : (2 * (i - COAT / 2) + 1) / COAT)), 1));
    coat.instanceCount = 1;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...uniforms(), uTurn: { value: 0 }, uPet: { value: 0 }, uCoat: { value: 0 } },
      side: THREE.DoubleSide, // le scan a de fines coutures : on y voit la peau d'en face, pas la rue
      vertexShader: /* glsl */ `
        attribute float aShell; varying float vShell;
        uniform float uTurn, uPet; varying vec3 vN, vP, vQ;
        void turn( inout vec3 p, float a ) { float c = cos( a ), s = sin( a ); p.xz = vec2( c * p.x + s * p.z, c * p.z - s * p.x ); }
        ${PULSE_GLSL}
        void main() {
          vec3 p = position, n = normal;
          vQ = p;
          float head = smoothstep( 0.145, 0.2, p.y );
          vec3 q = p - vec3( 0.0, 0.0, 0.03 );
          turn( q, uTurn * head ); turn( n, uTurn * head );
          p = q + vec3( 0.0, 0.0, 0.03 );
          p += n * 0.0022 * ( sin( uTime * 1.9 ) + 0.35 * uPet * sin( uTime * 60.0 ) ) * ( 1.0 - head ) * smoothstep( 0.02, 0.1, p.y );
          vShell = aShell;
          // Poil ras sur le museau et les pattes, plus long sur le dos et le poitrail, couché vers le bas.
          float long_ = mix( 0.0024, 0.0062, smoothstep( 0.02, 0.09, vQ.y ) * ( 1.0 - 0.7 * smoothstep( 0.03, 0.06, vQ.z ) * smoothstep( 0.17, 0.19, vQ.y ) ) );
          p += ( n * aShell + vec3( 0.0, -0.75, 0.0 ) * aShell * aShell ) * long_;
          vec4 w = modelMatrix * vec4( p * ${CAT_SCALE}, 1.0 );
          vP = w.xyz; vN = mat3( modelMatrix ) * n;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vP, vQ; varying float vShell; uniform float uPet, uCoat;
        ${PULSE_GLSL}
        ${FOG_GLSL}
        ${FIGURE_LIGHT}
        float hash( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
        float noise( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( hash( i ), hash( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash( i + vec3( 0, 1, 0 ) ), hash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
            mix( mix( hash( i + vec3( 0, 0, 1 ) ), hash( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash( i + vec3( 0, 1, 1 ) ), hash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
        void main() {
          if ( vShell > 0.0 ) {
            // Ni poil sur les yeux ni sur la truffe ; ailleurs, chaque brin s'amincit vers sa pointe.
            if ( vQ.z > 0.045 ) {
              vec2 a = ( vQ.xy - vec2( 0.0107, 0.2205 ) ) / vec2( 0.0135, 0.0108 ), b = ( vQ.xy - vec2( -0.0235, 0.2195 ) ) / vec2( 0.008, 0.011 );
              vec2 q = ( vQ.xy - vec2( -0.0064, 0.2045 ) ) / vec2( 0.0085, 0.0085 );
              if ( min( min( dot( a, a ), dot( b, b ) ), dot( q, q ) ) < 1.0 ) discard;
            }
            if ( ! gl_FrontFacing || noise( vQ * 1650.0 ) * 0.7 + noise( vQ * 620.0 ) * 0.3 < mix( 0.34, 0.74, vShell ) ) discard;
          }
          vec3 v = cameraPosition - vP;
          float dist = length( v );
          v /= dist;
          // Poil : mèches fines étirées vers le bas, rayures de tigré.
          vec3 k = vec3( vQ.x, vQ.y * 0.35, vQ.z );
          float hair = noise( k * 900.0 ) * 0.6 + noise( k * 380.0 ) * 0.4;
          vec3 n = normalize( normalize( vN ) + ( hair - 0.5 ) * 0.5 );
          float stripe = smoothstep( 0.4, 0.68, noise( vec3( vQ.x * 22.0, vQ.y * 95.0 + vQ.z * 40.0, vQ.z * 26.0 ) + 3.0 ) + 0.25 * ( hair - 0.5 ) );
          vec3 fur = mix( vec3( 0.088, 0.06, 0.042 ), vec3( 0.022, 0.017, 0.014 ), stripe );
          // Plastron et chaussettes blanches, aux bords fondus.
          float white = smoothstep( 0.05, 0.1, vQ.z - 0.5 * abs( vQ.x ) + 0.03 * ( hair - 0.5 ) ) * smoothstep( 0.19, 0.13, vQ.y );
          white = max( white, smoothstep( 0.03, 0.012, vQ.y + 0.01 * hair ) * step( 0.03, vQ.z ) );
          fur = mix( fur, vec3( 0.42, 0.38, 0.34 ), white );
          fur *= 0.3 + 1.4 * hair;
          float axis = 5.0 * sin( -vP.z / 24.0 );
          vec3 l = street( n, v, vP.x - axis ) * dawn( vP.z ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.14, vQ.y ) );
          vec3 c = fur * l * 2.4 + pow( 1.0 - max( dot( normalize( vN ), v ), 0.0 ), 3.0 ) * l * 0.16;
          // Le fond du pelage reste à l'ombre, les pointes accrochent la lumière.
          c *= uCoat > 0.5 ? 0.5 + 0.85 * vShell : 1.0;
          if ( !gl_FrontFacing ) c = fur * 0.5 * dawn( vP.z );
          // Truffe et bouche.
          if ( vQ.z > 0.045 ) {
            vec2 q = vQ.xy - vec2( -0.0064, 0.2068 );
            float nose = smoothstep( 0.0006, -0.0006, max( abs( q.x ) - 0.0042 - 0.9 * q.y, abs( q.y ) - 0.0026 ) );
            float lips = abs( q.y + 0.0088 - 0.0024 * cos( abs( q.x ) * 620.0 ) ) + 9.0 * max( abs( q.x ) - 0.009, 0.0 );
            lips = min( lips, abs( q.x ) + 9.0 * max( abs( q.y + 0.0045 ) - 0.002, 0.0 ) );
            c *= 1.0 - 0.75 * smoothstep( 0.0011, 0.0003, lips );
            c = mix( c, ( vec3( 0.34, 0.13, 0.12 ) + 0.25 * pow( max( n.y, 0.0 ), 2.0 ) ) * l, nose );
          }
          // Yeux ambrés, pupille fendue : ils renvoient la lumière de la rue.
          vec2 e1 = ( vQ.xy - vec2( 0.0107, 0.2205 ) ) / vec2( 0.0115, 0.0088 ), e2 = ( vQ.xy - vec2( -0.0235, 0.2195 ) ) / vec2( 0.006, 0.009 );
          // Caressé, il ferme les yeux : il n'en reste qu'un trait.
          float shut = 1.0 - 0.8 * smoothstep( 0.2, 0.8, uPet );
          e1.y = e1.y / shut + 1.2 * ( 1.0 - shut ) * ( 1.0 - e1.x * e1.x ); e2.y = e2.y / shut + 1.2 * ( 1.0 - shut ) * ( 1.0 - e2.x * e2.x );
          float eye = min( length( e1 ), length( e2 ) );
          if ( vQ.z > 0.045 && eye < 1.0 ) {
            vec2 e = length( e1 ) < length( e2 ) ? e1 + vec2( 0.1, 0.0 ) : e2 - vec2( 0.1, 0.0 );
            // Pupille en amande, assez ouverte dans la nuit ; iris plus clair au bord, cerné de noir.
            float pupil = length( vec2( e.x / 0.56, e.y / 0.9 ) );
            vec3 iris = mix( vec3( 0.2, 0.15, 0.03 ), vec3( 0.5, 0.36, 0.08 ), smoothstep( 0.25, 0.85, length( e ) ) );
            iris *= 0.7 + 0.5 * noise( vec3( atan( e.y, e.x ) * 9.0, 1.0, 1.0 ) );
            iris *= 0.55 + 0.45 * smoothstep( 0.8, -0.1, e.y );
            c = mix( iris, vec3( 0.012 ), max( max( smoothstep( 1.0, 0.86, pupil ), smoothstep( 0.76, 0.96, eye ) ), smoothstep( 0.4, 0.7, uPet ) ) );
            c += vec3( 1.0, 0.85, 0.7 ) * smoothstep( 0.2, 0.1, length( e - vec2( -0.3, 0.38 ) ) ) * ( 1.0 - smoothstep( 0.1, 0.4, uPet ) );
          }
          gl_FragColor = vec4( mix( c, HAZE, veil( dist ) ), 1.0 );
          ${OUT}`,
    });
    const o = new THREE.Mesh(coat, m);
    o.frustumCulled = false; // elle tourne et respire dans le shader
    o.position.set(curveX(CAT.s) + CAT.u, CAT.y, -CAT.s);
    o.rotation.y = CAT_YAW;
    o.layers.enable(DETAIL_LAYER);
    const head = new THREE.Group();
    head.position.z = 0.03 * CAT_SCALE;
    const gear = headgear(season);
    if (gear) {
      gear.position.multiplyScalar(CAT_SCALE);
      gear.scale.setScalar(CAT_SCALE);
      head.add(gear);
    }
    head.add(whiskers(g));
    o.add(head);
    return o;
  }, [source, season]);
  useDispose(mesh);
  const pet = useMemo(() => ({ left: 0, hit: new THREE.SphereGeometry(0.26, 12, 8).translate(curveX(CAT.s) + CAT.u, CAT.y + 0.17, -CAT.s) }), []);
  useEffect(() => () => pet.hit.dispose(), [pet]);
  useEffect(() => onCue(({ noise }) => void (noise === "ronron" && (pet.left = PURR))), [pet]);
  useFrame((_, dt) => {
    // De loin, une seule couche suffit.
    const near = Math.hypot(world.x - mesh.position.x, world.z - mesh.position.z) < 9;
    mesh.geometry.instanceCount = near ? (lite ? COAT / 2 : COAT) : 1;
    mesh.material.uniforms.uCoat.value = near ? 1 : 0;
    const a = Math.atan2(world.x - mesh.position.x, world.z - mesh.position.z) - mesh.rotation.y;
    let turn = THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)) + SCAN_TURN, -0.7, 1.3);
    const u = mesh.material.uniforms.uTurn;
    const h = Math.min(dt, 0.1);
    pet.left = Math.max(0, pet.left - h);
    const bliss = mesh.material.uniforms.uPet;
    bliss.value += ((pet.left > 0 ? 1 : 0) - bliss.value) * (1 - Math.exp(-h * 5));
    // Il frotte sa tête contre la main.
    if (!world.reduced) turn += 0.42 * bliss.value * Math.sin((PURR - pet.left) * 3.1);
    if (mesh.children[0]) mesh.children[0].rotation.y = u.value;
    u.value += (turn - u.value) * (world.reduced ? 1 : 1 - Math.exp(-h * (2.2 + 4 * bliss.value)));
  });
  return (
    <>
      <primitive object={mesh} />
      <mesh geometry={pet.hit} visible={false} {...touchable(() => enter("chat"), 14)} />
    </>
  );
}

export default function Life({ lite, rain, dry }: { lite: boolean; rain: boolean; dry: boolean }) {
  const { nodes } = useGlb("/world/life.glb") as unknown as { nodes: Record<string, THREE.Mesh> };
  return (
    <>
      <Cat source={nodes.cat} season={getSeason()} lite={lite} />
      <People lite={lite} dry={dry} />
      {!world.reduced && <Steam />}
      {rain && !world.reduced && <Rain count={lite ? 500 : 1700} />}
    </>
  );
}
