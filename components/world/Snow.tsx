"use client";
import * as THREE from "three";
import { ALLEY_GLSL } from "@/lib/alley";
import { world } from "@/lib/world";
import { useDecor, type Built } from "./decor";
import { draw, OUT, uniforms } from "./festive";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL } from "./pulse";

/** Neige : de gros flocons lents dans une boîte accrochée à la caméra. */
export function snowfall(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aFlake", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => draw(i, 3)), 4));
  g.instanceCount = count;
  const m = new THREE.ShaderMaterial({
    uniforms: uniforms(),
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aFlake; varying vec2 vQ; varying float vA, vZ;
      ${PULSE_GLSL}
      ${ALLEY_GLSL}
      const vec3 BOX = vec3( 9.0, 7.0, 22.0 );
      void main() {
        float w = aFlake.w * 6.2831;
        vec3 p = aFlake.xyz * BOX + vec3( 0.16, -0.62 - 0.4 * aFlake.w, 0.05 ) * uTime;
        p.xz += vec2( sin( uTime * 0.9 + w ), cos( uTime * 0.7 + w * 1.7 ) ) * 0.16;
        vec3 o = cameraPosition - vec3( 4.5, 2.6, 20.0 );
        p = o + mod( p - o, BOX );
        vec4 v = viewMatrix * vec4( p, 1.0 );
        float d = -v.z;
        v.xy += position.xy * ( 0.006 + 0.010 * fract( aFlake.w * 7.0 ) );
        float axis = 5.0 * sin( -p.z / 24.0 );
        // Ni sous les auvents, ni collé à l'objectif.
        vA = smoothstep( 0.7, 2.0, d ) * smoothstep( 22.0, 14.0, d ) * max( step( abs( p.x - axis ), 3.0 ), inCourt( p ) ) * step( 0.0, p.y );
        vQ = position.xy; vZ = p.z;
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vA, vZ;
      ${PULSE_GLSL}
      void main() {
        float a = vA * smoothstep( 1.0, 0.25, length( vQ ) );
        vec3 c = mix( vec3( 0.62, 0.62, 0.8 ), vec3( 0.95, 0.78, 0.66 ), 0.5 + 0.5 * sin( vZ * 0.8 ) );
        gl_FragColor = vec4( c * dawn( vZ ), a * 0.85 );
        ${OUT}`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 4;
  o.layers.set(DETAIL_LAYER);
  return o;
}

const build = (lite: boolean): Built => ({ root: world.reduced ? new THREE.Group() : snowfall(lite ? 700 : 2400) });

/** Il neige chez le visiteur, donc dans la rue. */
export default function Snow({ lite }: { lite: boolean }) {
  return <primitive object={useDecor(build, lite).root} />;
}
