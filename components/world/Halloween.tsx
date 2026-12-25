"use client";
import * as THREE from "three";
import { panels } from "@/lib/street";
import { world } from "@/lib/world";
import { useDecor } from "./decor";
import { draw, garlands, gates, ground, HAZE, lights, NOOKS, OUT, painted, uniforms, VEIL, wires } from "./festive";
import { DETAIL_LAYER } from "./materials";
import { PULSE_GLSL } from "./pulse";

const TINTS = [new THREE.Color(1, 0.28, 0.02), new THREE.Color(0.55, 0.12, 1), new THREE.Color(1, 0.42, 0.05)];

/** Citrouilles creusées, une bougie dedans. Position, taille, orientation et visage de chacune. */
function pumpkins() {
  const o = new THREE.Group();
  const g = new THREE.SphereGeometry(1, 64, 36);
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const flat = Math.hypot(x, z);
    // Côtes, et creux autour de la queue.
    const k = 1 - 0.13 * (1 - Math.abs(Math.sin(a * 5))) ** 1.6 * flat;
    p.setXYZ(i, x * k, y * 0.78 - 0.3 * Math.exp(-flat * flat * 9) * Math.sign(y) * (y > 0 ? 1 : 0.4), z * k);
  }
  g.computeVertexNormals();
  // La couture de la sphère garde une normale commune.
  const n = g.getAttribute("normal");
  for (let j = 0; j <= 36; j++) {
    const a = j * 65;
    const v = new THREE.Vector3().fromBufferAttribute(n, a).add(new THREE.Vector3().fromBufferAttribute(n, a + 64)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(a + 64, v.x, v.y, v.z);
  }
  const at: { p: THREE.Vector3; r: number; yaw: number }[] = [];
  for (const { at: foot, side } of gates()) {
    at.push({ p: foot, r: 0.34, yaw: -side * 0.28 });
    at.push({ p: foot.clone().add(new THREE.Vector3(-side * 0.46, 0, 0.3)), r: 0.21, yaw: -side * 0.1 });
    at.push({ p: foot.clone().add(new THREE.Vector3(side * 0.42, 0, 0.32)), r: 0.25, yaw: -side * 0.5 });
  }
  NOOKS.forEach(([s, u], i) => {
    const facing = -Math.sign(u) * 0.75;
    at.push({ p: ground(s, u), r: 0.24 + 0.06 * draw(i, 1), yaw: facing });
    at.push({ p: ground(s + 0.5, u * 0.98), r: 0.16, yaw: facing * 1.2 });
  });
  const mesh = new THREE.InstancedMesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      vertexShader: /* glsl */ `
        varying vec3 vN, vP, vQ; varying float vI;
        void main() {
          vec4 w = modelMatrix * instanceMatrix * vec4( position, 1.0 );
          vP = w.xyz; vQ = position; vN = normalize( mat3( instanceMatrix ) * normal ); vI = float( gl_InstanceID );
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vP, vQ; varying float vI;
        ${PULSE_GLSL}
        ${VEIL}
        float tri( vec2 p, vec2 s ) { p.x = abs( p.x ); return max( -p.y - s.y, p.x * s.y / s.x + p.y * 0.55 - s.y * 0.45 ); }
        // Visage creusé : négatif à l'intérieur.
        float face( vec2 q ) {
          float kind = mod( vI, 3.0 );
          vec2 e = vec2( abs( q.x ) - 0.34, q.y - 0.2 );
          float tilt = kind < 1.0 ? 0.35 : kind < 2.0 ? -0.15 : 0.0;
          e.y += e.x * tilt;
          float d = kind < 2.0 ? tri( e, vec2( 0.17, 0.12 ) ) : length( e * vec2( 1.0, 0.8 ) ) - 0.13;
          d = min( d, tri( q - vec2( 0.0, 0.0 ), vec2( 0.07, 0.06 ) ) );
          // Large sourire, avec trois dents.
          float mouth = max( length( q - vec2( 0.0, 0.1 ) ) - 0.56, -( length( q - vec2( 0.0, 0.3 ) ) - 0.6 ) );
          vec2 t = vec2( abs( abs( q.x ) - 0.13 ), q.y + 0.31 );
          mouth = max( mouth, -max( t.x - 0.05, abs( t.y - ( q.x > 0.0 ? 0.02 : -0.1 ) ) - 0.05 ) );
          return min( d, mouth );
        }
        void main() {
          vec3 v = cameraPosition - vP; float dist = length( v ); v /= dist;
          vec3 n = normalize( vN );
          float rib = abs( sin( atan( vQ.z, vQ.x ) * 5.0 ) );
          vec3 skin = mix( vec3( 0.32, 0.055, 0.004 ), vec3( 0.62, 0.17, 0.012 ), rib );
          skin *= 0.85 + 0.25 * fract( sin( floor( atan( vQ.z, vQ.x ) * 60.0 ) * 7.1 ) * 91.0 );
          vec3 l = vec3( 0.4, 0.38, 0.6 ) * ( 0.6 + 0.4 * n.y ) + vec3( 1.0, 0.62, 0.38 ) * pow( 0.5 - 0.5 * n.x, 2.0 );
          l *= 0.35 + 0.65 * smoothstep( -0.78, 0.1, vQ.y );
          float gloss = 0.05 + 0.5 * pow( 1.0 - max( dot( n, v ), 0.0 ), 5.0 );
          vec3 c = ( skin * l + gloss * l * 0.35 ) * dawn( vP.z );
          float flick = 0.82 + 0.12 * sin( uTime * 7.0 + vI * 2.0 ) + 0.1 * sin( uTime * 12.7 + vI * 5.0 );
          if ( vQ.z > 0.2 ) {
            float d = face( vQ.xy );
            // Chair épaisse sur le bord de la coupe, flamme derrière ; la peau rougeoie autour.
            float w = max( fwidth( d ), 0.004 );
            c += vec3( 1.0, 0.22, 0.02 ) * 0.35 * flick * exp( -max( d, 0.0 ) * 13.0 );
            vec3 fire = mix( vec3( 1.5, 0.42, 0.04 ), vec3( 3.4, 1.75, 0.45 ), smoothstep( 0.0, -0.07, d ) ) * flick;
            c = mix( c, fire, smoothstep( w, -w, d ) );
          }
          gl_FragColor = vec4( mix( c, ${HAZE}, veil( dist ) ), 1.0 );
          ${OUT}`,
    }),
    at.length,
  );
  const stalk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.13, 0.42, 7).rotateZ(0.25), painted(new THREE.Color(0.1, 0.12, 0.035)), at.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const glow: number[] = [];
  at.forEach(({ p: foot, r, yaw }, i) => {
    q.setFromAxisAngle(up, yaw);
    const s = new THREE.Vector3(r, r, r);
    mesh.setMatrixAt(i, m.compose(foot.clone().setY(r * 0.76), q, s));
    stalk.setMatrixAt(i, m.compose(foot.clone().setY(r * 1.42), q, s));
    glow.push(foot.x + Math.sin(yaw) * r * 1.5, 0.017, foot.z + Math.cos(yaw) * r * 1.5, r * 4.2);
  });
  mesh.frustumCulled = stalk.frustumCulled = false;
  o.add(mesh, stalk, pools(glow));
  return o;
}

/** Lueur des bougies sur le sol. */
function pools(at: number[]) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.instanceCount = at.length / 4;
  const o = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: "attribute vec4 aAt; varying vec2 vQ; varying float vS; void main() { vQ = position.xz; vS = aAt.z; gl_Position = projectionMatrix * viewMatrix * vec4( aAt.xyz + position * aAt.w, 1.0 ); }",
      fragmentShader: `varying vec2 vQ; varying float vS; ${PULSE_GLSL} void main() { float a = max( 0.0, 1.0 - length( vQ ) ); gl_FragColor = vec4( vec3( 1.0, 0.33, 0.05 ) * 0.42, a * a * ( 0.85 + 0.15 * sin( uTime * 7.0 + vS * 3.0 ) ) ); }`,
    }),
  );
  o.frustumCulled = false;
  o.renderOrder = 1;
  o.layers.set(DETAIL_LAYER);
  return o;
}

/** Chauves-souris : elles tournent entre les toits en battant des ailes. */
function bats(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  // Une aile dentelée, puis son reflet, et un petit corps à oreilles.
  const wing = [[0, 0.06], [0.42, 0.24], [1, 0.05], [0.74, 0.02], [0.66, -0.14], [0.46, -0.03], [0.34, -0.2], [0.16, -0.06], [0, -0.14]];
  const pos: number[] = [];
  for (const side of [-1, 1]) for (let i = 1; i < wing.length - 1; i++) for (const k of [0, i, i + 1]) pos.push(wing[k][0] * side, 0, wing[k][1]);
  for (const [x, z] of [[-0.09, 0.02], [0.09, 0.02], [0, -0.34], [-0.09, 0], [-0.07, 0.22], [0.01, 0.1], [0.09, 0], [0.07, 0.22], [-0.01, 0.1], [-0.08, 0], [0.08, 0], [0, 0.13]]) pos.push(x, 0.02, z);
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => draw(i, 6)), 4));
  g.instanceCount = count;
  const o = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; varying float vD;
        ${PULSE_GLSL}
        vec3 path( float t ) {
          float home = mix( -4.0, 104.0, pow( aSeed.x, 1.7 ) );
          float s = home + 9.0 * sin( t * 0.43 + aSeed.y * 6.0 );
          return vec3( 5.0 * sin( s / 24.0 ) + 2.7 * sin( t * 0.71 + aSeed.z * 6.0 ), 5.0 + 2.6 * aSeed.w + 0.9 * sin( t * 1.1 + aSeed.x * 9.0 ), -s );
        }
        void main() {
          float t = uTime * ( 0.75 + 0.4 * aSeed.w ) + aSeed.y * 40.0;
          vec3 c = path( t );
          vec3 f = normalize( path( t + 0.06 ) - c );
          vec3 r = normalize( cross( f, vec3( 0.0, 1.0, 0.0 ) ) );
          vec3 u = cross( r, f );
          float beat = sin( uTime * ( 15.0 + 5.0 * aSeed.x ) + aSeed.z * 9.0 );
          float x = abs( position.x );
          float a = beat * 0.75 * smoothstep( 0.05, 0.4, x );
          vec3 q = vec3( position.x * cos( a ), position.y + x * sin( a ) - 0.1 * beat, position.z );
          vec4 v = viewMatrix * vec4( c + ( r * q.x + u * q.y + f * q.z ) * 0.4, 1.0 );
          vD = -v.z;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: `varying float vD; ${VEIL} void main() { gl_FragColor = vec4( mix( vec3( 0.012, 0.006, 0.02 ), ${HAZE}, veil( vD ) ), 1.0 ); ${OUT}`,
    }),
  );
  o.frustumCulled = false;
  return o;
}

/** Hitodama, les feux follets des histoires japonaises : ils s'effacent quand on approche. */
function wisps(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at: number[] = [];
  for (let i = 0; i < count; i++) {
    const s = 7 + ((i + 0.5 * draw(i, 1)) / count) * 98;
    const p = ground(s, (i % 2 ? 1 : -1) * (0.9 + 1.5 * draw(i, 2)), 1.7 + 0.9 * draw(i, 3));
    at.push(p.x, p.y, p.z, draw(i, 4));
  }
  g.setAttribute("aAt", new THREE.InstancedBufferAttribute(new Float32Array(at), 4));
  g.instanceCount = count;
  const o = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aAt; varying vec2 vQ; varying float vA, vS;
        ${PULSE_GLSL}
        void main() {
          float t = uTime * 0.35 + aAt.w * 20.0;
          vec3 p = aAt.xyz + vec3( 0.7 * sin( t ), 0.22 * sin( t * 2.3 ), 0.9 * cos( t * 0.8 ) );
          vec4 v = viewMatrix * vec4( p, 1.0 );
          vA = smoothstep( 2.4, 5.0, -v.z ) * smoothstep( 46.0, 26.0, -v.z );
          v.xy += position.xy * vec2( 0.34, 0.5 );
          vQ = position.xy; vS = aAt.w;
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vA, vS;
        ${PULSE_GLSL}
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        void main() {
          vec2 q = vQ;
          float up = q.y + 0.45;
          // La flamme ondule et s'effile vers le haut.
          q.x += ( noise( vec2( q.y * 2.2 - uTime * 1.5, vS * 40.0 ) ) - 0.5 ) * 0.7 * max( up, 0.0 );
          float wide = up < 0.0 ? sqrt( max( 0.0, 0.1 - up * up ) ) : 0.316 * pow( max( 0.0, 1.0 - up / 1.25 ), 1.35 );
          float body = smoothstep( 0.0, 0.2, wide - abs( q.x ) );
          float halo = exp( -dot( vQ + vec2( 0.0, 0.4 ), vQ + vec2( 0.0, 0.4 ) ) * 5.0 ) * smoothstep( 1.0, 0.5, max( abs( vQ.x ), abs( vQ.y ) ) );
          vec3 c = mix( vec3( 0.05, 0.3, 1.1 ), vec3( 0.75, 1.7, 2.3 ), body * smoothstep( 0.55, -0.1, up ) ) * body * 1.3 + vec3( 0.06, 0.24, 0.75 ) * halo;
          gl_FragColor = vec4( c * vA * ( 0.85 + 0.15 * sin( uTime * 5.0 + vS * 30.0 ) ), 1.0 );
        }`,
    }),
  );
  o.frustumCulled = false;
  o.renderOrder = 3;
  o.layers.set(DETAIL_LAYER);
  return o;
}

/** Nappes de brume au ras du sol. */
function mist(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(Float32Array.from({ length: count * 4 }, (_, i) => draw(i, 11)), 4));
  g.instanceCount = count;
  const o = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: uniforms(),
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; varying vec2 vQ; varying float vA, vS, vZ, vY;
        ${PULSE_GLSL}
        void main() {
          // La brume accompagne le visiteur, devant lui.
          float wz = cameraPosition.z + mod( -aSeed.x * 26.0 - cameraPosition.z, 26.0 ) - 28.0;
          float s = -wz;
          vec3 p = vec3( 5.0 * sin( s / 24.0 ) + ( aSeed.y - 0.5 ) * 6.0 + sin( uTime * 0.12 + aSeed.w * 6.0 ) * 0.9, 0.18 + 0.2 * aSeed.z, wz );
          vec4 v = viewMatrix * vec4( p, 1.0 );
          v.xy += position.xy * vec2( 2.6, 0.62 );
          vQ = position.xy; vS = aSeed.w; vZ = wz; vY = p.y + position.y * 0.62;
          vA = smoothstep( 2.0, 6.0, -v.z ) * smoothstep( 28.0, 19.0, -v.z );
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying float vA, vS, vZ, vY;
        ${PULSE_GLSL}
        float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
        float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( hash( i ), hash( i + vec2( 1, 0 ) ), f.x ), mix( hash( i + vec2( 0, 1 ) ), hash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
        void main() {
          vec2 q = vQ * vec2( 2.2, 0.8 ) + vec2( uTime * 0.07, 0.0 ) + vS * 40.0;
          float n = noise( q * 1.4 ) * 0.65 + noise( q * 3.3 ) * 0.35;
          float a = smoothstep( 0.25, 0.8, n ) * max( 0.0, 1.0 - dot( vQ, vQ ) ) * smoothstep( 0.0, 0.25, vY );
          gl_FragColor = vec4( vec3( 0.25, 0.2, 0.34 ) * dawn( vZ ), a * vA * 0.4 );
          ${OUT}`,
    }),
  );
  o.frustumCulled = false;
  o.renderOrder = 2;
  o.layers.set(DETAIL_LAYER);
  return o;
}

/** Toiles d'araignée dans les angles du portique. */
function webs() {
  const hero = panels.hero;
  const line: number[] = [];
  const put = (a: THREE.Vector3, b: THREE.Vector3) => line.push(...a.toArray(), ...b.toArray());
  for (const side of [-1, 1]) {
    const at = (r: number, a: number) => new THREE.Vector3(side * (3.18 - Math.cos(a) * r), -0.02 - Math.sin(a) * r, 0.1);
    const rays = 7;
    const long = (k: number) => 1.15 - 0.34 * Math.sin((k / (rays - 1)) * Math.PI) + 0.1 * draw(k, side + 3);
    for (let k = 0; k < rays; k++) {
      const a = (k / (rays - 1)) * (Math.PI / 2);
      put(at(0, 0), at(long(k), a));
      if (k === rays - 1) continue;
      const b = ((k + 1) / (rays - 1)) * (Math.PI / 2);
      for (let i = 1; i <= 8; i++) {
        const r = (i / 8.4) ** 1.15;
        const p = at(long(k) * r, a);
        const q = at(long(k + 1) * r, b);
        // Chaque fil pend vers le centre de la toile.
        const mid = p.clone().lerp(q, 0.5).lerp(at(0, 0), 0.1);
        put(p, mid);
        put(mid, q);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(line, 3));
  const o = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xb9b2c6, transparent: true, opacity: 0.42 }));
  o.layers.set(DETAIL_LAYER);
  const center = new THREE.Vector3(...hero.center).setY(hero.center[1] - hero.h / 2 - 0.12);
  o.applyMatrix4(new THREE.Matrix4().makeBasis(new THREE.Vector3(...hero.right), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...hero.normal)).setPosition(center));
  return o;
}

function build(lite: boolean) {
  const root = new THREE.Group();
  const { bulbs, wire } = garlands(TINTS);
  for (const b of bulbs) if (b.color.g > 0.55) b.color = TINTS[0];
  root.add(lights(bulbs), wires(wire), pumpkins(), webs(), wisps(lite ? 9 : 16));
  if (!world.reduced) root.add(bats(lite ? 14 : 34), mist(lite ? 12 : 34));
  return { root };
}

export default function Halloween({ lite }: { lite: boolean }) {
  return <primitive object={useDecor(build, lite).root} />;
}
