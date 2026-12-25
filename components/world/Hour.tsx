"use client";
import { useLoader, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { now } from "@/lib/hour";
import { hour, pulse } from "./pulse";

const EVERY = 30_000;

/** Verse l'heure du visiteur dans les valeurs que lisent les matériaux de la rue. */
export function setHour() {
  const t = now();
  hour.uVault.value.setRGB(...t.vault);
  hour.uLow.value.setRGB(...t.low);
  hour.uHigh.value.setRGB(...t.high);
  hour.uLamps.value.setRGB(...t.lamps);
  hour.uGlow.value.set(...t.glow);
  hour.uHaze.value.setRGB(...t.haze);
  hour.uBoost.value = t.boost;
  hour.uWet.value = t.wet;
  pulse.sky.value = t.sky;
  pulse.snow.value = t.weather === "neige" ? 1 : 0;
  return t;
}

/** Décode une image encodée en racine carrée vers des valeurs linéaires HDR. */
function decode(img: HTMLImageElement, range: number) {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, c.width, c.height).data;
  const out = new Float32Array(px.length);
  const row = c.width * 4;
  for (let y = 0; y < c.height; y++)
    for (let i = 0; i < row; i++) {
      const v = px[y * row + i] / 255;
      out[(c.height - 1 - y) * row + i] = i % 4 === 3 ? 1 : v * v * range;
    }
  const t = new THREE.DataTexture(out, c.width, c.height, THREE.RGBAFormat, THREE.FloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Ciel, brume et reflets, selon l'heure ; la lumière avance avec l'horloge. */
export default function Hour() {
  const { gl, scene } = useThree();
  const start = useMemo(setHour, []);
  const dusk = useLoader(THREE.TextureLoader, "/world/sky.webp");
  const other = useLoader(THREE.TextureLoader, `/world/sky-${start.backdrop}.webp`);
  const env = useLoader(THREE.ImageLoader, start.day > 0.5 ? "/world/env-jour.webp" : "/world/env.webp");

  useLayoutEffect(() => {
    const src = decode(env, 16);
    const pm = new THREE.PMREMGenerator(gl);
    const rt = pm.fromEquirectangular(src);
    scene.environment = rt.texture;
    src.dispose();
    pm.dispose();
    return () => {
      scene.environment = null;
      rt.dispose();
    };
  }, [env, gl, scene]);

  const material = useMemo(() => {
    for (const t of [dusk, other]) {
      t.colorSpace = THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
    }
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: { tSky: { value: dusk }, tOther: { value: other }, uBlend: { value: 0 }, uGrey: { value: 0 }, uSky: pulse.sky, uFlash: pulse.flash, uHaze: hour.uHaze },
      vertexShader: `varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4( mat3( viewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }`,
      fragmentShader: `varying vec3 d; uniform sampler2D tSky, tOther; uniform vec3 uHaze, uFlash; uniform float uSky, uBlend, uGrey;
        void main(){ vec3 n = normalize( d ); float h = max( n.y, 0.0 );
        vec2 uv = vec2( atan( -n.z, n.x ) / 6.2831853 + 0.5, asin( h ) / 1.5707963 );
        vec3 c = texture2D( tSky, uv ).rgb; c = c * c * 4.0; c *= 0.95 / ( 1.0 + 1.1 * dot( c, vec3( 0.3, 0.5, 0.2 ) ) );
        c = mix( c, vec3( 0.86, 0.9, 1.08 ) * dot( c, vec3( 0.25, 0.4, 0.2 ) ), uGrey );
        vec3 o = texture2D( tOther, uv ).rgb; c = mix( c, o * o * 4.0, uBlend );
        c = mix( uHaze * 1.2, c, smoothstep( 0.0, 0.16, h ) ) * uSky + uFlash * 0.12;
        gl_FragColor = vec4( c, 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Un grain imperceptible fond les paliers d'un ciel presque noir.
        gl_FragColor.rgb += ( fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) / 170.0;
        }`,
    });
  }, [dusk, other]);

  useEffect(() => {
    let backdrop = start.backdrop;
    const tick = () => {
      const t = setHour();
      material.uniforms.uBlend.value = t.blend;
      material.uniforms.uGrey.value = 0.75 * Math.max(0, t.cloud - 0.5) * 2 * (1 - t.day);
      (scene.fog as THREE.FogExp2 | null)?.color.setRGB(...t.haze);
      (scene.background as THREE.Color | null)?.setRGB(...t.haze);
      if (t.backdrop === backdrop) return;
      // La visite dure : le ciel suivant se charge à l'instant où celui du soir occupe toute la place.
      backdrop = t.backdrop;
      new THREE.TextureLoader().load(`/world/sky-${backdrop}.webp`, (next) => {
        next.wrapS = THREE.RepeatWrapping;
        next.generateMipmaps = false;
        next.minFilter = THREE.LinearFilter;
        material.uniforms.tOther.value = next;
      });
    };
    tick();
    const timer = setInterval(tick, EVERY);
    return () => clearInterval(timer);
  }, [material, scene, start]);

  return (
    <mesh material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[10, 48, 24]} />
    </mesh>
  );
}
