"use client";
import { useLoader } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { panes, probe } from "@/lib/street";
import { DETAIL_LAYER } from "./materials";
import { hour, PULSE_GLSL, pulse } from "./pulse";

const COLS = 4;
const ROWS = Math.ceil(panes.length / COLS);
const rad = (d: number) => ((d * Math.PI) / 180).toFixed(5);

const vert = /* glsl */ `
attribute vec3 aProbe, aRight;
attribute vec2 aCell, aLocal;
varying vec3 vWorld, vProbe, vRight;
varying vec2 vCell, vLocal;
void main() {
  vWorld = position; vProbe = aProbe; vRight = aRight; vCell = aCell; vLocal = aLocal;
  gl_Position = projectionMatrix * viewMatrix * vec4( position, 1.0 );
}`;

const frag = /* glsl */ `
varying vec3 vWorld, vProbe, vRight;
varying vec2 vCell, vLocal;
uniform sampler2D tPanes;
uniform float fogDensity;
uniform vec3 uVault, uLamps;
${PULSE_GLSL}

float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
float noise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y );
}

void main() {
  vec3 right = normalize( vRight );
  vec3 N = cross( right, vec3( 0.0, 1.0, 0.0 ) );
  vec3 I = vWorld - cameraPosition;
  float dist = length( I );
  I /= dist;
  float cosT = clamp( -dot( I, N ), 0.0, 1.0 );
  // Deux faces de verre réfléchissent chacune 4 % de face, bien plus en lumière rasante (un peu tempérée).
  float F = 0.07 + 0.7 * pow( 1.0 - cosT, 5.0 );

  // Le verre n'est jamais parfaitement plan : le reflet ondule à peine.
  vec2 w = vec2( noise( vWorld.xy * 1.7 + vWorld.z * 1.7 ), noise( vWorld.yx * 1.3 + vWorld.z * 1.3 + 7.0 ) ) - 0.5;
  vec3 R = reflect( I, normalize( N + ( right * w.x + vec3( 0.0, w.y, 0.0 ) ) * 0.012 ) );

  // Point réellement touché : la façade d'en face ou le sol, vu depuis la sonde.
  float t = ${probe.across.toFixed(2)} / max( dot( R, N ), 0.02 );
  if ( R.y < 0.0 ) t = min( t, vWorld.y / -R.y );
  vec3 d = normalize( vWorld + R * min( t, 60.0 ) - vProbe );
  float lon = atan( -dot( d, right ), dot( d, N ) );
  float lat = asin( clamp( d.y, -1.0, 1.0 ) );
  vec2 uv = vec2( lon / PI + 0.5, ( ${rad(probe.lat1)} - lat ) / ${rad(probe.lat1 - probe.lat0)} );
  uv = ( vCell + clamp( uv, 0.004, 0.996 ) ) / vec2( ${COLS}.0, ${ROWS}.0 );
  vec3 c = texture2D( tPanes, vec2( uv.x, 1.0 - uv.y ) ).rgb;
  c = min( c * c * 16.0, vec3( 5.0 ) ) * rise( vWorld.z ) * uLamps;
  c = c * ( 1.0 + 0.8 * uVault ) + 0.12 * uVault; // de jour, la façade d'en face est en pleine lumière

  // Voile de poussière, plus marqué au bas de la vitre.
  float dirt = noise( vWorld.xy * 5.0 + vWorld.z * 5.0 ) * 0.6 + noise( vWorld.xy * 23.0 + vWorld.z * 19.0 ) * 0.4;
  dirt = ( 0.012 + 0.07 * exp( -vLocal.y * 7.0 ) ) * smoothstep( 0.3, 0.8, dirt );

  float clear = exp( -fogDensity * fogDensity * dist * dist );
  gl_FragColor = vec4( ( c * F + vec3( 0.2, 0.18, 0.2 ) * dirt ) * clear, ( F + 0.03 + dirt ) * clear );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Vitres des boutiques : chacune reflète le trottoir d'en face, calculé une fois pour toutes. */
export default function Glass() {
  const map = useLoader(THREE.TextureLoader, "/world/panes.webp");
  const mesh = useMemo(() => {
    map.colorSpace = THREE.NoColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    const a: Record<string, number[]> = { position: [], aProbe: [], aRight: [], aCell: [], aLocal: [] };
    const index: number[] = [];
    panes.forEach((p, i) => {
      const right = new THREE.Vector3(...p.right);
      const out = new THREE.Vector3().crossVectors(right, new THREE.Vector3(0, 1, 0));
      const c = new THREE.Vector3(...p.center);
      const eye = c.clone().addScaledVector(out, probe.off).setY(probe.z);
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = c.clone().addScaledVector(right, (x * p.w) / 2);
        a.position.push(q.x, q.y + (y * p.h) / 2, q.z);
        a.aProbe.push(...eye.toArray());
        a.aRight.push(...right.toArray());
        a.aCell.push(i % COLS, Math.floor(i / COLS));
        a.aLocal.push(((x + 1) / 2) * p.w, ((y + 1) / 2) * p.h);
      }
      const k = i * 4;
      index.push(k, k + 1, k + 2, k, k + 2, k + 3);
    });
    const g = new THREE.BufferGeometry();
    for (const [name, v] of Object.entries(a)) g.setAttribute(name, new THREE.Float32BufferAttribute(v, v.length / panes.length / 4));
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: `#define PI 3.14159265\n${frag}`,
      uniforms: { tPanes: { value: map }, fogDensity: { value: 0.0085 }, uTime: pulse.time, uWake: pulse.wake, ...hour },
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    const o = new THREE.Mesh(g, m);
    o.renderOrder = 2;
    o.layers.set(DETAIL_LAYER);
    return o;
  }, [map]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}
