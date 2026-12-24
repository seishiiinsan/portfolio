"use client";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { curveSlope, curveX, panes } from "@/lib/street";
import { world } from "@/lib/world";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL, pulse } from "./pulse";

const FOG_GLSL = /* glsl */ `
const vec3 HAZE = vec3( 0.0685, 0.0545, 0.1329 );
float veil( float dist ) { float f = 0.0085 * dist; return 1.0 - exp( -f * f ); }`;
const OUT = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const uniforms = () => ({ uTime: pulse.time, uWake: pulse.wake });
/** Tirage reproductible : la rue est la même à chaque visite. */
const draw = (i: number, k = 0) => {
  const h = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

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
          vA = 0.0016 / w * smoothstep( 1.0, 2.6, dist ) * step( abs( p.x - axis ), 3.0 ) * step( 0.0, p.y );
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

/** Lumière de la rue sur un corps : douce du ciel, chaude des vitrines de part et d'autre, reflet du sol. */
const FIGURE_LIGHT = /* glsl */ `
vec3 street( vec3 n, vec3 v, float x ) {
  float side = n.x * -sign( x );
  vec3 l = vec3( 0.2, 0.19, 0.31 ) * ( 0.65 + 0.35 * n.y );
  l += vec3( 1.25, 0.8, 0.5 ) * pow( max( 0.5 - 0.5 * side, 0.0 ), 2.2 ) * 0.9;
  l += vec3( 0.5, 0.42, 0.55 ) * pow( max( 0.5 + 0.5 * side, 0.0 ), 2.0 ) * 0.8;
  return l;
}`;

/** Écart de rue où les passants vivent, devant le visiteur (mètres). */
const NEAR = 11;
const FAR = 62;

/** Passants sous leur parapluie : des silhouettes au loin, qui s'effacent avant qu'on les rejoigne. */
function Walkers({ count, source }: { count: number; source: THREE.Mesh }) {
  const { mesh, people } = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    const base = unpack(source);
    for (const k of ["position", "normal", "uv", "color"]) g.setAttribute(k, base.getAttribute(k));
    g.setIndex(base.index);
    const at = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    const how = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    at.setUsage(THREE.DynamicDrawUsage);
    how.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("aAt", at);
    g.setAttribute("aHow", how);
    g.instanceCount = count;
    const people = Array.from({ length: count }, (_, i) => ({
      s: NEAR + ((i + 0.5 * draw(i, 1)) / count) * (FAR - NEAR) - 10,
      u: (i % 2 ? 1 : -1) * (1.5 + draw(i, 2) * 1.1),
      dir: i % 3 === 1 ? 1 : -1, // 1 : s'éloigne, -1 : vient vers nous
      v: 0.95 + draw(i, 4) * 0.4,
      size: 0.93 + draw(i, 5) * 0.1,
      look: draw(i, 6),
    }));
    const m = new THREE.ShaderMaterial({
      uniforms: uniforms(),
      side: THREE.DoubleSide,
      transparent: true,
      vertexShader: /* glsl */ `
        attribute vec4 aAt, aHow; attribute vec4 color;
        varying vec3 vN, vC, vP; varying float vA, vKind;
        ${PULSE_GLSL}
        vec2 turn( vec2 p, float a ) { float c = cos( a ), s = sin( a ); return vec2( c * p.x - s * p.y, s * p.x + c * p.y ); }
        void main() {
          // aAt : position, cap ; aHow : pas, opacité, taille, tenue.
          vec3 p = position, n = normal;
          float leg = uv.x < 0.25 ? 1.0 : uv.x > 0.75 ? -1.0 : 0.0;
          float ph = aHow.x * 3.14159265;
          if ( leg != 0.0 ) {
            float a = sin( ph ) * leg;
            // Le genou plie quand la jambe revient vers l'avant.
            float bend = 0.75 * pow( max( cos( ph ) * leg, 0.0 ), 1.5 ) * smoothstep( 0.62, 0.42, p.y );
            p.yz = turn( p.yz - vec2( 0.5, 0.0 ), bend ) + vec2( 0.5, 0.0 );
            p.yz = turn( p.yz - vec2( 0.92, 0.0 ), -a * 0.42 ) + vec2( 0.92, 0.0 );
          } else {
            p.x += 0.012 * sin( ph );
            p.z += 0.03 * ( p.y - 0.9 );
          }
          p.y += 0.022 * abs( cos( ph ) ) - 0.012;
          p *= aHow.z;
          p.xz = vec2( aAt.w * p.x + 0.0, aAt.w * p.z );
          n.xz *= aAt.w;
          vec4 w = vec4( p + aAt.xyz, 1.0 );
          vP = w.xyz; vN = n; vA = aHow.y;
          vKind = 1.0 - uv.y; // 1 : toile du parapluie
          float t = aHow.w;
          vec3 coat = t < 0.33 ? vec3( 0.55, 0.62, 0.95 ) : t < 0.66 ? vec3( 1.9, 1.55, 1.2 ) : vec3( 0.8 );
          vec3 cloth = t < 0.4 ? vec3( 1.0 ) : t < 0.7 ? vec3( 0.09, 0.09, 0.13 ) : vec3( 0.75, 0.12, 0.1 );
          vC = color.rgb * ( vKind > 0.75 ? cloth : coat );
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vC, vP; varying float vA, vKind;
        ${PULSE_GLSL}
        ${FOG_GLSL}
        ${FIGURE_LIGHT}
        void main() {
          vec3 v = cameraPosition - vP;
          float dist = length( v );
          v /= dist;
          vec3 n = normalize( vN );
          if ( ! gl_FrontFacing ) n = -n;
          float axis = 5.0 * sin( -vP.z / 24.0 );
          vec3 l = street( n, v, vP.x - axis ) * dawn( vP.z );
          vec3 c = vC * l;
          float rim = pow( 1.0 - abs( dot( n, v ) ), 3.0 );
          c += rim * l * ( vKind > 0.75 ? 0.32 : 0.14 );
          // Toile de parapluie : la lumière la traverse un peu.
          if ( vKind > 0.75 ) c += vC * vec3( 0.32, 0.27, 0.3 ) * dawn( vP.z );
          gl_FragColor = vec4( mix( c, HAZE, veil( dist ) ), vA );
          ${OUT}`,
    });
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 1;
    return { mesh: o, people };
  }, [count, source]);
  useDispose(mesh);

  useFrame((_, dt) => {
    const at = mesh.geometry.getAttribute("aAt") as THREE.InstancedBufferAttribute;
    const how = mesh.geometry.getAttribute("aHow") as THREE.InstancedBufferAttribute;
    const me = -world.z;
    const span = FAR - NEAR;
    people.forEach((q, i) => {
      if (!world.reduced) q.s += q.dir * q.v * Math.min(dt, 0.1);
      // Sorti de la zone, il réapparaît à l'autre bout, invisible au moment du saut.
      const rel = ((((q.s - me - NEAR) % span) + span) % span) + NEAR;
      const s = me + rel;
      const n = Math.hypot(1, curveSlope(s));
      at.setXYZW(i, curveX(s) + q.u / n, 0, -(s - (q.u * curveSlope(s)) / n), -q.dir);
      const seen = THREE.MathUtils.smoothstep(rel, NEAR, NEAR + 4) * (1 - THREE.MathUtils.smoothstep(rel, FAR - 10, FAR)) * (s < 108 ? 1 : 0);
      how.setXYZW(i, (q.s * q.dir) / 0.68 + q.look, seen, q.size, q.look);
    });
    at.needsUpdate = how.needsUpdate = true;
  });
  return <primitive object={mesh} />;
}

/** Le chat du quartier : assis sur l'armoire électrique, à hauteur des lanternes, il respire et suit le visiteur du regard. */
const CAT_SCALE = 1.25;
const CAT = { s: 10.15, u: 3.55, y: 1.115 };

/** Bonnet de Noël, posé entre les oreilles ; il tourne avec la tête. */
function santaHat() {
  const head = new THREE.Group();
  head.position.z = 0.03 * CAT_SCALE;
  const at = new THREE.Group();
  at.position.set(0.004, 0.258, 0.022).multiplyScalar(CAT_SCALE);
  at.rotation.set(-0.12, -0.45, 0.16);
  at.scale.setScalar(CAT_SCALE);
  const cloth = (r: number, g: number, b: number) =>
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms(), uColor: { value: new THREE.Color(r, g, b) } },
      vertexShader: "varying vec3 vN, vP; void main() { vec4 w = modelMatrix * vec4( position, 1.0 ); vP = w.xyz; vN = normalize( mat3( modelMatrix ) * normal ); gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `varying vec3 vN, vP; uniform vec3 uColor; ${PULSE_GLSL} ${FIGURE_LIGHT}
        void main() { gl_FragColor = vec4( uColor * street( normalize( vN ), vec3( 0.0 ), 1.0 ) * dawn( vP.z ), 1.0 ); ${OUT}`,
    });
  const red = cloth(0.75, 0.03, 0.025);
  const white = cloth(0.95, 0.92, 0.88);
  // Cône mou, dont la pointe retombe sur le côté.
  const cone = new THREE.CylinderGeometry(0.004, 0.034, 0.085, 18, 8, true);
  const p = cone.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const k = p.getY(i) / 0.085 + 0.5;
    p.setXYZ(i, p.getX(i) - 0.05 * k * k, p.getY(i) + 0.0425 - 0.035 * k * k * k, p.getZ(i));
  }
  cone.computeVertexNormals();
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.012, 12, 10), white);
  tip.position.set(-0.052, 0.05, 0);
  const brim = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.0085, 10, 24).rotateX(Math.PI / 2), white);
  at.add(new THREE.Mesh(cone, red), tip, brim);
  head.add(at);
  head.traverse((o) => o.layers.enable(DETAIL_LAYER));
  return head;
}

function Cat({ source, hat }: { source: THREE.Mesh; hat: boolean }) {
  const mesh = useMemo(() => {
    const g = unpack(source);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...uniforms(), uTurn: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uTurn; varying vec3 vN, vP, vQ;
        void turn( inout vec3 p, float a ) { float c = cos( a ), s = sin( a ); p.xz = vec2( c * p.x + s * p.z, c * p.z - s * p.x ); }
        ${PULSE_GLSL}
        void main() {
          vec3 p = position, n = normal;
          vQ = p;
          float head = smoothstep( 0.145, 0.2, p.y );
          vec3 q = p - vec3( 0.0, 0.0, 0.03 );
          turn( q, uTurn * head ); turn( n, uTurn * head );
          p = q + vec3( 0.0, 0.0, 0.03 );
          p += n * 0.0022 * sin( uTime * 1.9 ) * ( 1.0 - head ) * smoothstep( 0.02, 0.1, p.y );
          vec4 w = modelMatrix * vec4( p * ${CAT_SCALE}, 1.0 );
          vP = w.xyz; vN = mat3( modelMatrix ) * n;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vP, vQ;
        ${PULSE_GLSL}
        ${FOG_GLSL}
        ${FIGURE_LIGHT}
        float hash( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
        float noise( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( hash( i ), hash( i + vec3( 1, 0, 0 ) ), f.x ), mix( hash( i + vec3( 0, 1, 0 ) ), hash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
            mix( mix( hash( i + vec3( 0, 0, 1 ) ), hash( i + vec3( 1, 0, 1 ) ), f.x ), mix( hash( i + vec3( 0, 1, 1 ) ), hash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }
        void main() {
          vec3 v = cameraPosition - vP;
          float dist = length( v );
          v /= dist;
          // Poil : mèches fines étirées vers le bas, rayures de tigré.
          vec3 k = vec3( vQ.x, vQ.y * 0.35, vQ.z );
          float hair = noise( k * 900.0 ) * 0.6 + noise( k * 380.0 ) * 0.4;
          vec3 n = normalize( normalize( vN ) + ( hair - 0.5 ) * 0.5 );
          float stripe = smoothstep( 0.4, 0.68, noise( vec3( vQ.x * 22.0, vQ.y * 95.0 + vQ.z * 40.0, vQ.z * 26.0 ) + 3.0 ) + 0.25 * ( hair - 0.5 ) );
          vec3 fur = mix( vec3( 0.05, 0.036, 0.028 ), vec3( 0.02, 0.016, 0.014 ), stripe );
          // Plastron et chaussettes blanches, aux bords fondus.
          float white = smoothstep( 0.05, 0.1, vQ.z - 0.5 * abs( vQ.x ) + 0.03 * ( hair - 0.5 ) ) * smoothstep( 0.19, 0.13, vQ.y );
          white = max( white, smoothstep( 0.03, 0.012, vQ.y + 0.01 * hair ) * step( 0.03, vQ.z ) );
          fur = mix( fur, vec3( 0.42, 0.38, 0.34 ), white );
          fur *= 0.6 + 0.8 * hair;
          float axis = 5.0 * sin( -vP.z / 24.0 );
          vec3 l = street( n, v, vP.x - axis ) * dawn( vP.z ) * ( 0.55 + 0.45 * smoothstep( 0.0, 0.14, vQ.y ) );
          vec3 c = fur * l * 2.4 + pow( 1.0 - max( dot( normalize( vN ), v ), 0.0 ), 3.0 ) * l * 0.16;
          // Yeux ambrés, pupille fendue : ils renvoient la lumière de la rue.
          vec2 e1 = ( vQ.xy - vec2( 0.0107, 0.2205 ) ) / vec2( 0.0115, 0.0088 ), e2 = ( vQ.xy - vec2( -0.0235, 0.2195 ) ) / vec2( 0.006, 0.009 );
          float eye = min( length( e1 ), length( e2 ) );
          if ( vQ.z > 0.045 && eye < 1.0 ) {
            float slit = min( abs( e1.x + 0.1 ), abs( e2.x - 0.1 ) );
            c = mix( vec3( 0.95, 0.62, 0.12 ), vec3( 0.02 ), max( smoothstep( 0.32, 0.18, slit ), smoothstep( 0.8, 1.0, eye ) ) );
          }
          gl_FragColor = vec4( mix( c, HAZE, veil( dist ) ), 1.0 );
          ${OUT}`,
    });
    const o = new THREE.Mesh(g, m);
    o.position.set(curveX(CAT.s) + CAT.u, CAT.y, -CAT.s);
    o.rotation.y = -0.85;
    o.layers.enable(DETAIL_LAYER);
    if (hat) o.add(santaHat());
    return o;
  }, [source, hat]);
  useDispose(mesh);
  useFrame((_, dt) => {
    const a = Math.atan2(world.x - mesh.position.x, world.z - mesh.position.z) - mesh.rotation.y;
    const turn = THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)) + 0.45, -0.7, 1.3); // la tête du scan est déjà un peu tournée
    const u = mesh.material.uniforms.uTurn;
    if (mesh.children[0]) mesh.children[0].rotation.y = u.value;
    u.value += (turn - u.value) * (world.reduced ? 1 : 1 - Math.exp(-Math.min(dt, 0.1) * 2.2));
  });
  return <primitive object={mesh} />;
}

export default function Life({ lite, rain }: { lite: boolean; rain: boolean }) {
  const { nodes } = useGLTF("/world/life.glb", false, true) as unknown as { nodes: Record<string, THREE.Mesh> };
  return (
    <>
      <Cat source={nodes.cat} hat={!rain} />
      <Walkers source={nodes.walker} count={lite ? 4 : 7} />
      {!world.reduced && <Steam />}
      {rain && !world.reduced && <Rain count={lite ? 500 : 1700} />}
    </>
  );
}
