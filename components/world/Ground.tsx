"use client";
import { useFrame, useLoader, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { BAKED_GAIN } from "./materials";
import { PULSE_GLSL, SNOW_GLSL, TRAIN_GLSL, hour, pulse } from "./pulse";

const vert = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vUvStreet;
varying vec3 vWorld;
varying vec4 vRefl;
uniform mat4 reflMatrix;
void main() {
  vUvStreet = uv;
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vWorld = w.xyz;
  vRefl = reflMatrix * w;
  vec4 mvPosition = viewMatrix * w;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const frag = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec2 vUvStreet;
varying vec3 vWorld;
varying vec4 vRefl;
uniform sampler2D tDiffuse, tNormal, tArm, tMask, tLight, tRefl;
uniform float uRain, uShiver, uWet;
uniform sampler2D tDay;
uniform vec3 uVault, uLow, uHigh, uLamps;
uniform vec4 uSteps[ 8 ];
${PULSE_GLSL}
${SNOW_GLSL}
${TRAIN_GLSL}

vec2 hash2( vec2 p ) { return fract( sin( vec2( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ) ) ) * 43758.5453 ); }

/** Ronds laissés par les gouttes : une goutte par case, tirée ailleurs à chaque cycle. */
vec2 drops( vec2 p, float cell, float speed ) {
  vec2 q = p / cell, id = floor( q );
  vec2 h = hash2( id );
  float t = uTime * speed + h.x * 7.0, k = floor( t );
  t -= k;
  vec2 c = 0.3 + 0.4 * hash2( id + k * 1.7 );
  vec2 d = fract( q ) - c;
  float r = length( d ) + 1e-4;
  float ring = r - t * 0.3;
  return d / r * sin( ring * 70.0 ) * exp( -ring * ring * 900.0 ) * ( 1.0 - t ) * ( 1.0 - t );
}

/** Ondes laissées par les pas, qui s'élargissent et meurent. */
vec2 wakes( vec2 p ) {
  vec2 sum = vec2( 0.0 );
  for ( int i = 0; i < 8; i ++ ) {
    float age = uTime - uSteps[ i ].z;
    if ( age > 3.4 ) continue;
    vec2 d = p - uSteps[ i ].xy;
    float r = length( d ) + 1e-3, ring = r - age * 1.55;
    if ( abs( ring ) > 0.7 ) continue;
    sum += d / r * sin( ring * 21.0 ) * exp( -ring * ring * 9.0 ) * exp( -age * 0.85 ) * min( r * 2.0, 1.0 ) * uSteps[ i ].w;
  }
  return sum;
}

vec3 refl( vec2 uv, float lod ) { return min( textureLod( tRefl, uv, lod ).rgb, vec3( 14.0 ) ); }

void main() {
  vec2 st = vWorld.xz / 2.3;
  vec3 mask = texture2D( tMask, vUvStreet ).rgb;
  vec3 light = texture2D( tLight, vUvStreet ).rgb;
  light = light * light * ${(4 * BAKED_GAIN).toFixed(2)} * rise( vWorld.z ) * uLamps + uFlash * 0.7 + trainLight( vWorld, vec3( 0.0, 1.0, 0.0 ) ) * 0.5;
  vec3 day = texture2D( tDay, vUvStreet ).rgb;
  day = lift( day * day );
  light += day.r * uVault + day.g * uLow + day.b * uHigh;
  vec3 arm = texture2D( tArm, st ).rgb;
  vec3 albedo = texture2D( tDiffuse, st ).rgb * 0.62;
  // Variation à grande échelle, pour casser la répétition.
  albedo *= 0.75 + 0.5 * texture2D( tArm, st * 0.13 ).g;
  albedo *= mix( 0.35, 1.7, mask.b );
  float paint = mask.r * ( 0.55 + 0.45 * arm.r );
  albedo = mix( albedo, vec3( 0.5, 0.5, 0.47 ), paint * 0.85 );

  float puddle = smoothstep( 0.12, 0.62, mask.g + ( 0.5 - arm.r ) * 0.25 - 0.55 * ( 1.0 - uWet ) );
  // Sec, le bitume s'éclaircit et ne brille presque plus.
  albedo *= mix( 1.55, 1.0, uWet );
  vec3 toCam = cameraPosition - vWorld;
  float dist = length( toCam );
  vec3 V = toCam / dist;

  vec2 n = ( texture2D( tNormal, st ).xy * 2.0 - 1.0 ) * ( 1.0 - puddle ) * 0.55;
  // Frémissement discret de l'eau.
  n += puddle * 0.006 * vec2( sin( vWorld.x * 9.0 + uTime * 1.3 + sin( vWorld.z * 7.0 ) ), cos( vWorld.z * 11.0 - uTime * 1.1 ) );
  if ( dist < 14.0 ) n += wakes( vWorld.xz ) * ( 0.03 + 0.58 * puddle ) * ( 1.0 - smoothstep( 8.0, 14.0, dist ) );
  // Le métro passe : l'eau frissonne en vagues serrées.
  if ( uShiver > 0.001 ) n += uShiver * puddle * 0.09 * vec2( sin( vWorld.x * 34.0 + uTime * 41.0 ) * sin( vWorld.z * 23.0 ), sin( vWorld.z * 37.0 - uTime * 38.0 ) * sin( vWorld.x * 19.0 ) );
  if ( uRain > 0.0 && dist < 16.0 ) {
    vec2 wet = drops( vWorld.xz, 0.21, 1.5 ) + drops( vWorld.xz + 5.3, 0.33, 1.1 );
    n += wet * uRain * ( 0.12 + 0.5 * puddle ) * ( 1.0 - smoothstep( 6.0, 16.0, dist ) );
  }
  vec3 N = normalize( vec3( n.x, 1.0, -n.y ) );
  float cosT = saturate( dot( N, V ) );
  float rough = mix( 0.3 + 0.35 * arm.g, 0.02, puddle );
  float F = 0.028 + 0.972 * pow( 1.0 - cosT, 5.0 );
  F *= mix( 0.62, 1.0, puddle ) * mix( 0.22, 1.0, max( uWet, puddle ) );

  // Une surface rugueuse étire les reflets vers l'observateur : on moyenne une
  // colonne d'échantillons pris dans les mipmaps du rendu miroir.
  vec2 uv = vRefl.xy / vRefl.w + n * vec2( 0.055, 0.12 ) * mix( 1.0, 0.35, saturate( dist / 30.0 ) );
  vec3 r = vec3( 0.0 );
  float sum = 0.0;
  float spread = rough * 0.34;
  float lod = rough * 7.5;
  for ( int i = -4; i <= 4; i ++ ) {
    float k = float( i ) / 4.0;
    float g = exp( -2.2 * k * k );
    r += refl( clamp( uv + vec2( 0.0, k * spread ), 0.002, 0.998 ), lod ) * g;
    sum += g;
  }
  r /= sum;

  // Asphalte mouillé : diffus assombri, sauf la peinture.
  vec3 col = albedo * light * mix( 1.0, 0.42, puddle ) * arm.r * ( 1.0 - F ) + r * F * 1.25;
  if ( uSnow > 0.0 ) {
    // Tassée contre les façades, réduite à des traces là où l'on marche ; les flaques restent.
    float side = abs( vWorld.x - 5.0 * sin( -vWorld.z / 24.0 ) );
    float n = snowNoise( vWorld.xz * 0.9 ) * 0.55 + snowNoise( vWorld.xz * 3.1 ) * 0.3 + snowNoise( vWorld.xz * 11.0 ) * 0.15;
    float bank = smoothstep( 1.7, 3.3, side );
    float cover = smoothstep( 0.44, 0.62, n * 0.75 + bank * 0.62 + 0.07 + 0.12 * ( arm.g - 0.5 ) ) * ( 1.0 - 0.85 * puddle * ( 1.0 - bank ) );
    float grain = 0.86 + 0.14 * snowNoise( vWorld.xz * 60.0 ) + 0.12 * ( n - 0.5 );
    col = mix( col, vec3( 0.66, 0.69, 0.78 ) * grain * light + r * 0.015, cover * mix( 0.8, 0.97, bank ) );
  }
  if ( ! ( dot( col, vec3( 1.0 ) ) < 1.0e4 ) ) col = vec3( 0.0 );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const BASE = "/world/";

/** Chaussée mouillée : la scène est rendue une seconde fois en miroir, puis floutée selon l'humidité. */
export default function Ground({ source, scale, rain }: { source: THREE.Mesh; scale: number; rain: number }) {
  const { gl, scene, size, viewport } = useThree();
  const [diffuse, normal, arm, mask, light, day] = useLoader(THREE.TextureLoader, [
    `${BASE}asphalt-diffuse.webp`, `${BASE}asphalt-normal.webp`, `${BASE}asphalt-arm.webp`, `${BASE}ground-mask.webp`, `${BASE}ground-light.webp`, `${BASE}ground-day.webp`,
  ]);

  const target = useMemo(
    () =>
      new THREE.WebGLRenderTarget(16, 16, {
        type: THREE.HalfFloatType,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      }),
    [],
  );
  const mirror = useMemo(() => new THREE.PerspectiveCamera(), []);

  const mesh = useMemo(() => {
    diffuse.colorSpace = THREE.SRGBColorSpace;
    for (const t of [diffuse, normal, arm]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 12;
    }
    for (const t of [mask, light, day]) {
      t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 12;
    }
    for (const t of [diffuse, normal, arm, mask, light, day]) t.needsUpdate = true;
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        { tDiffuse: { value: null }, tNormal: { value: null }, tArm: { value: null }, tMask: { value: null }, tLight: { value: null }, tRefl: { value: null }, reflMatrix: { value: new THREE.Matrix4() } },
      ]),
    });
    m.uniforms.uTime = pulse.time;
    m.uniforms.uWake = pulse.wake;
    m.uniforms.uFlash = pulse.flash;
    m.uniforms.uSnow = pulse.snow;
    m.uniforms.uTrain = pulse.train;
    m.uniforms.uSteps = pulse.steps;
    m.uniforms.uShiver = pulse.shiver;
    Object.assign(m.uniforms, hour, { tDay: { value: day } });
    m.uniforms.uRain = { value: rain };
    Object.assign(m.uniforms.tDiffuse, { value: diffuse });
    Object.assign(m.uniforms.tNormal, { value: normal });
    Object.assign(m.uniforms.tArm, { value: arm });
    Object.assign(m.uniforms.tMask, { value: mask });
    Object.assign(m.uniforms.tLight, { value: light });
    Object.assign(m.uniforms.tRefl, { value: target.texture });
    const g = new THREE.Mesh(source.geometry, m);
    // La géométrie quantifiée porte sa mise à l'échelle dans la matrice du nœud.
    source.updateWorldMatrix(true, false);
    g.matrixAutoUpdate = false;
    g.matrix.copy(source.matrixWorld);
    return g;
  }, [source, diffuse, normal, arm, mask, light, day, target, rain]);

  useEffect(() => {
    const k = viewport.dpr * scale;
    target.setSize(Math.max(64, Math.round(size.width * k)), Math.max(64, Math.round(size.height * k)));
  }, [size, viewport.dpr, scale, target]);
  useEffect(() => () => target.dispose(), [target]);

  useFrame(({ camera }) => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.updateMatrixWorld();
    // Caméra symétrique par rapport au plan y = 0.
    const p = cam.position;
    const d = cam.getWorldDirection(new THREE.Vector3());
    mirror.position.set(p.x, -p.y, p.z);
    mirror.up.set(0, 1, 0);
    mirror.lookAt(p.x + d.x, -p.y - d.y, p.z + d.z);
    mirror.near = cam.near;
    mirror.far = cam.far;
    mirror.projectionMatrix.copy(cam.projectionMatrix);
    mirror.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    mirror.updateMatrixWorld();
    const u = (mesh.material as THREE.ShaderMaterial).uniforms;
    // Point (x,0,z) vu par la caméra miroir : même x à l'écran, y inversé.
    u.reflMatrix.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(mirror.projectionMatrix)
      .multiply(mirror.matrixWorldInverse);

    mesh.visible = false;
    const under = scene.getObjectByName("concrete_dark");
    if (under) under.visible = false;
    const prev = gl.getRenderTarget();
    const auto = gl.autoClear;
    gl.autoClear = true;
    gl.setRenderTarget(target);
    gl.render(scene, mirror);
    gl.setRenderTarget(prev);
    gl.autoClear = auto;
    mesh.visible = true;
    if (under) under.visible = true;
  });

  return <primitive object={mesh} />;
}
