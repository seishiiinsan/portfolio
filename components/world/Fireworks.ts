import * as THREE from "three";
import { burst, isFinale } from "@/lib/newYear";
import { curveX } from "@/lib/street";
import { world } from "@/lib/world";
import { OUT } from "./festive";
import { pulse } from "./pulse";

// Feux d'artifice : chaque fusée est un maillage d'étincelles dont le shader calcule la trajectoire.
// Ils éclatent dans la trouée de ciel au bout du regard, et se reflètent dans les flaques.

const COLORS = [
  [1, 0.5, 0.1], [1, 0.07, 0.04], [0.1, 0.35, 1], [0.12, 1, 0.25], [1, 0.12, 0.55], [1, 0.78, 0.45],
].map((c) => new THREE.Color(...(c as [number, number, number])));

/** Durée de la montée, puis de la vie d'un bouquet (secondes). */
const RISE = 1.25;
const LIFE = 3.4;

function sparks(count: number) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    // Directions régulières sur une sphère, légèrement brouillées.
    const y = 1 - (2 * (i + 0.5)) / count;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    at.set([Math.cos(a) * r, y, Math.sin(a) * r, (Math.sin(i * 127.1) * 43758.5453) % 1], i * 4);
  }
  g.setAttribute("aDir", new THREE.InstancedBufferAttribute(at, 4));
  g.instanceCount = count;
  return g;
}

const material = () =>
  new THREE.ShaderMaterial({
    uniforms: { uAge: { value: -1 }, uRadius: { value: 8 }, uFrom: { value: new THREE.Vector3() }, uAt: { value: new THREE.Vector3() }, uColor: { value: new THREE.Color() }, uCore: { value: new THREE.Color() }, uFall: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aDir;
      uniform float uAge, uRadius, uFall; uniform vec3 uFrom, uAt;
      varying vec2 vQ; varying float vLife, vSeed;
      float seed;
      // Une étincelle freine dans l'air, puis retombe.
      vec3 fly( float t ) {
        float shell = abs( seed ) < 0.3 ? 0.52 : 1.0;
        return uAt + aDir.xyz * uRadius * shell * ( 0.9 + 0.2 * abs( seed ) ) * ( 1.0 - exp( -2.6 * t ) ) - vec3( 0.0, uFall * 1.5 * t * t, 0.0 );
      }
      void main() {
        seed = aDir.w;
        vSeed = abs( seed );
        vec3 head, tail;
        if ( uAge < 0.0 ) {
          // La montée : une seule traînée, qui ralentit en approchant du sommet.
          float k = 1.0 + uAge / ${RISE.toFixed(2)}, up = 1.0 - ( 1.0 - k ) * ( 1.0 - k );
          float lag = 0.07 * ( 1.0 - k ) + 0.012;
          head = mix( uFrom, uAt, up );
          tail = mix( uFrom, uAt, max( up - lag, 0.0 ) );
          vLife = float( gl_InstanceID == 0 ) * 0.55 * smoothstep( 0.0, 0.25, k );
        } else {
          float t = uAge * ( 0.94 + 0.12 * vSeed );
          head = fly( t );
          tail = fly( max( t - 0.08 - 0.2 * smoothstep( 0.1, 1.4, t ), 0.0 ) );
          float last = 1.0 - smoothstep( 0.45, 1.0, t / ( ${LIFE.toFixed(1)} * ( 0.72 + 0.28 * vSeed ) ) );
          vLife = last * last;
          // En fin de course, les étincelles crépitent.
          vLife *= mix( 1.0, 0.45 + 0.55 * step( 0.5, fract( uAge * ( 5.0 + 4.0 * vSeed ) + vSeed * 9.0 ) ), smoothstep( 1.1, 2.0, uAge ) );
        }
        vec4 a = viewMatrix * vec4( tail, 1.0 ), b = viewMatrix * vec4( head, 1.0 );
        vec4 p = mix( a, b, position.y );
        vec2 along = normalize( b.xy / b.z - a.xy / a.z + vec2( 1e-6, 0.0 ) );
        float w = 0.0017 * -p.z * ( 0.35 + 0.65 * position.y );
        p.xy += vec2( -along.y, along.x ) * position.x * w;
        vQ = position.xy;
        gl_Position = projectionMatrix * p;
        if ( vLife < 0.004 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor, uCore; uniform float uAge;
      varying vec2 vQ; varying float vLife, vSeed;
      void main() {
        float body = ( 1.0 - vQ.x * vQ.x ) * vQ.y * vQ.y;
        vec3 c = vSeed < 0.3 ? uCore : uColor;
        // Blanc brûlant au départ, puis la couleur, puis la braise.
        c = mix( vec3( 1.0, 0.92, 0.8 ), c, smoothstep( 0.05, 0.45, uAge ) );
        c = mix( c, vec3( 1.0, 0.45, 0.14 ), 0.4 * smoothstep( 1.8, 3.2, uAge ) );
        gl_FragColor = vec4( c * body * vLife * ( 5.5 + 20.0 * exp( -5.0 * max( uAge, 0.0 ) ) ), 1.0 );
        ${OUT}`,
  });

type Shell = { mesh: THREE.Mesh<THREE.BufferGeometry, ReturnType<typeof material>>; age: number; power: number; free: boolean; popped: boolean };

export function fireworks(lite: boolean) {
  const group = new THREE.Group();
  const g = sparks(lite ? 180 : 460);
  const shells: Shell[] = Array.from({ length: lite ? 5 : 9 }, () => {
    const mesh = new THREE.Mesh(g, material());
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    return { mesh, age: 0, power: 1, free: true, popped: false };
  });
  let wait = 0.6;
  let turn = 0;
  const glow = new THREE.Color();

  const launch = () => {
    const shell = shells.find((s) => s.free);
    if (!shell) return;
    const u = shell.mesh.material.uniforms;
    const me = -world.z;
    // La trouée de ciel suit l'axe de la rue ; plus on approche du bout, plus il faut viser haut.
    const far = 46 + Math.random() * 14;
    const slope = (curveX(me + 30) - world.x) / 30;
    const lift = THREE.MathUtils.smoothstep(me, 55, 100);
    const x = world.x + slope * far + (Math.random() - 0.5) * 9;
    // À l'arrivée, au-dessus du portique ; ensuite, entre les toits.
    const angle = (me < 0 ? 0.37 : 0.22) + Math.random() * 0.12 + lift * 0.3;
    const y = 1.6 + far * Math.tan(angle);
    u.uAt.value.set(x, y, world.z - far);
    u.uFrom.value.set(x + (Math.random() - 0.5) * 5, 2, world.z - far);
    const c = turn++ % COLORS.length;
    u.uColor.value.copy(COLORS[c]);
    u.uCore.value.copy(COLORS[(c + 1 + Math.floor(Math.random() * 4)) % COLORS.length]);
    const willow = Math.random() < 0.28; // un saule : doré, qui retombe longuement
    if (willow) u.uColor.value.copy(u.uCore.value.copy(COLORS[0]));
    u.uFall.value = willow ? 1.7 : 0.8;
    shell.power = 0.75 + Math.random() * 0.5;
    u.uRadius.value = 9.5 * shell.power;
    shell.age = -RISE;
    shell.free = shell.popped = false;
    shell.mesh.visible = true;
  };

  /** Fait vivre les fusées ; renvoie la lueur qu'elles jettent sur la rue. */
  const update = (dt: number) => {
    wait -= dt;
    if (wait <= 0) {
      launch();
      wait = isFinale() ? 0.45 + Math.random() * 0.35 : 0.9 + Math.random() * 1.7;
    }
    glow.setRGB(0, 0, 0);
    for (const s of shells) {
      if (s.free) continue;
      s.age += dt;
      const u = s.mesh.material.uniforms;
      u.uAge.value = s.age;
      if (s.age >= 0) {
        if (!s.popped) {
          s.popped = true;
          const { x, z } = u.uAt.value;
          burst({ x, z, distance: u.uAt.value.distanceTo(new THREE.Vector3(world.x, 1.6, world.z)), power: s.power });
        }
        // Montée adoucie, longue descente : une lueur, jamais un éclair.
        const k = THREE.MathUtils.smoothstep(s.age, 0, 0.22) * Math.exp(-1.5 * s.age) * s.power;
        const c = u.uColor.value as THREE.Color;
        glow.r += (c.r * 0.75 + 0.25) * k;
        glow.g += (c.g * 0.75 + 0.2) * k;
        glow.b += (c.b * 0.75 + 0.2) * k;
      }
      if (s.age > LIFE) {
        s.free = true;
        s.mesh.visible = false;
      }
    }
    const most = Math.max(glow.r, glow.g, glow.b, 1);
    pulse.flash.value.copy(glow).multiplyScalar(0.42 / most);
  };
  return { group, update };
}
