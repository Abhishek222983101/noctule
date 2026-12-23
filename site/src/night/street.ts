// The street: wet cobbles that carry the lights of the house, the lamp, and what stands about at night.
import { type Color, CylinderGeometry, Group, LatheGeometry, MeshBasicMaterial, Mesh, PlaneGeometry, SphereGeometry, TorusGeometry, Vector2, Vector3 } from "three";
import { Reflector } from "three/addons/objects/Reflector.js";
import { type Palette, WIDTH } from "./house.ts";
import { Kit, type Stuffs } from "./kit.ts";
import { cobbles, glow } from "./surfaces.ts";

export type Street = {
  group: Group;
  /** Where a bat can hang. */
  hook: Vector3;
  /** Where the light of the lamp comes from. */
  lampAt: Vector3;
  mirror(on: boolean): void;
  light(state: { lamp: number; ground: Color; sky: Color; fog: Color; rooms: number }): void;
};

export function makeStreet(palette: Palette, stuffs: Stuffs, share: number): Street {
  const group = new Group();
  const stones = cobbles();
  const hook = new Vector3(-33.6, 11.9, 44.3);
  const lampAt = new Vector3(-31.2, 14.2, 44);
  const ground = new Reflector(new PlaneGeometry(420, 120), {
    textureWidth: Math.round(innerWidth * share),
    textureHeight: Math.round(innerHeight * share),
    clipBias: 0.002,
    multisample: 0,
    shader: {
      name: "WetStreet",
      uniforms: {
        color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
        stones: { value: stones.map }, relief: { value: stones.normalMap }, wet: { value: stones.wet },
        ground: { value: palette.moonSoft.clone() }, sky: { value: palette.night.clone() }, fogInk: { value: palette.night.clone() }, lampInk: { value: palette.lamp.clone() }, lampAt: { value: lampAt.clone() }, lampOn: { value: 1 }, rooms: { value: 1 }, wide: { value: WIDTH / 2 },
      },
      vertexShader: /* glsl */ `
        uniform mat4 textureMatrix; varying vec4 vMirror; varying vec3 vWorld;
        void main() { vMirror = textureMatrix * vec4(position, 1.); vWorld = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse; uniform sampler2D stones; uniform sampler2D relief; uniform sampler2D wet;
        uniform vec3 color; uniform vec3 ground; uniform vec3 sky; uniform vec3 fogInk; uniform vec3 lampInk; uniform vec3 lampAt; uniform float lampOn; uniform float rooms; uniform float wide;
        varying vec4 vMirror; varying vec3 vWorld;
        void main() {
          vec2 uv = vWorld.xz / 9.;
          float stone = texture2D(stones, uv).r;
          vec3 bump = texture2D(relief, uv).xyz * 2. - 1.;
          float water = clamp(texture2D(wet, uv * .37).r * .75 + texture2D(wet, uv).r * .55, 0., 1.);
          vec3 toEye = cameraPosition - vWorld; float far = length(toEye); vec3 eye = toEye / far;
          float graze = pow(1. - clamp(eye.y, 0., 1.), 3.);
          vec2 at = vMirror.xy / vMirror.w;
          vec2 shake = bump.xy * (.012 + .02 * (1. - water)) * clamp(30. / far, .25, 1.);
          // A wet street draws every light long, towards the reader.
          vec3 seen = vec3(0.); float all = 0.;
          for (int n = -3; n <= 3; n++) { float w = 1. - abs(float(n)) * .2; seen += texture2D(tDiffuse, at + shake + vec2(0., float(n) * (.006 + .012 * (1. - water)))).rgb * w; all += w; }
          seen /= all;
          vec3 up = normalize(vec3(bump.x, 2.2, bump.y));
          vec3 toLamp = lampAt - vWorld; float d2 = dot(toLamp, toLamp);
          vec3 light = ground * (.32 + .5 * max(0., dot(up, normalize(vec3(-.5, .8, .5))))) + lampInk * lampOn * max(0., dot(up, normalize(toLamp))) * 210. / (d2 + 40.);
          float front = smoothstep(wide + 3., wide - 5., abs(vWorld.x)) * smoothstep(16., 0., vWorld.z);
          light += lampInk * rooms * front * .75;
          vec3 ink = vec3(.21, .2, .175) * stone * light;
          ink = mix(ink, ink * .5, water * .6);
          float shine = mix(.1, .78, water) * mix(.22, 1., graze);
          ink += seen * shine;
          vec3 middle = normalize(normalize(toLamp) + eye);
          ink += lampInk * lampOn * pow(max(0., dot(up, middle)), 60.) * water * 1.6 * 90. / (d2 + 60.);
          ink = mix(ink, fogInk, smoothstep(70., 190., far) * .85);
          gl_FragColor = vec4(ink, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    },
  });
  const ink = ground.material as unknown as { uniforms: Record<string, { value: unknown }> };
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, 0, 57);
  group.add(ground);
  let mirrors = true;
  let turn = 0;
  const draw = ground.onBeforeRender;
  ground.onBeforeRender = (...all) => {
    // Rippled water: every second picture is enough.
    turn += 1;
    if (mirrors && (turn % 2 === 1 || turn < 4)) draw.apply(ground, all);
  };

  const c = palette.moon.clone();
  const iron = palette.night.clone().lerp(palette.moonSoft, 0.12);
  const kit = new Kit(stuffs);
  // Pavement and kerb.
  kit.box(200, 0.24, 14.2, "plaster", c.clone().multiplyScalar(0.28), [0, 0.02, -2.1], [0, 0, 0], 0.05);
  for (let n = -24; n < 24; n += 1) kit.box(3.6, 0.3, 0.5, "plaster", c.clone().multiplyScalar(0.34 + ((n * 7 + 70) % 5) * 0.02), [n * 3.64, 0.05, 5.2], [0, 0, 0], 0.05);
  // The lamp on the near side: a pole, an arm, a hood.
  const { x, z } = lampAt;
  const px = x - 3.8;
  kit.add(new LatheGeometry([new Vector2(0.95, 0), new Vector2(0.95, 0.3), new Vector2(0.6, 0.55), new Vector2(0.5, 1.5), new Vector2(0.3, 1.8), new Vector2(0.22, 4), new Vector2(0.17, 14.8), new Vector2(0.28, 14.9), new Vector2(0.28, 15.2), new Vector2(0.08, 15.6), new Vector2(0, 16)], 20), "metal", iron, [px, 0, z]);
  kit.rod([px, 15.05, z], [x + 0.25, 15.05, z], 0.1, "metal", iron, 10).rod([px, 13.4, z], [px + 1.7, 15, z], 0.07, "metal", iron, 8);
  kit.add(new TorusGeometry(0.42, 0.055, 8, 24), "metal", iron, [px + 0.62, 14.5, z]);
  kit.add(new LatheGeometry([new Vector2(0.09, 0.62), new Vector2(0.16, 0.5), new Vector2(0.3, 0.36), new Vector2(0.95, -0.02), new Vector2(1.05, -0.16)], 30), "metal", palette.night.clone().lerp(palette.moonSoft, 0.2), [x, 14.45, z]);
  // At the house: bollards, a bench, bins, a letter box.
  for (const bx of [-17, -9, 9, 17]) kit.add(new LatheGeometry([new Vector2(0.2, 0), new Vector2(0.2, 0.1), new Vector2(0.14, 0.2), new Vector2(0.13, 0.95), new Vector2(0.17, 1), new Vector2(0.13, 1.1), new Vector2(0, 1.2)], 14), "metal", iron, [bx, 0.1, 4.7]);
  const bench = WIDTH / 2 + 3.6;
  for (const y of [0.62, 0.62, 0.62]) kit.box(3, 0.08, 0.2, "wood", c.clone().multiplyScalar(0.4), [bench + 5, y, 2.6]);
  for (let s = 0; s < 3; s += 1) kit.box(3, 0.08, 0.19, "wood", palette.wall.clone().multiplyScalar(2), [bench + 5, 0.66, 2.3 + s * 0.23]).box(3, 0.17, 0.07, "wood", palette.wall.clone().multiplyScalar(2), [bench + 5, 0.98 + s * 0.24, 2.12 - s * 0.04], [-0.12, 0, 0]);
  for (const s of [-1.2, 1.2]) kit.box(0.1, 1.45, 0.12, "metal", iron, [bench + 5 + s, 0.8, 2.08]).box(0.1, 0.6, 0.12, "metal", iron, [bench + 5 + s, 0.35, 2.75]);
  for (const [bx, tone] of [[-WIDTH / 2 - 2.2, 0.32], [-WIDTH / 2 - 3.7, 0.26]] as const) {
    kit.add(new CylinderGeometry(0.58, 0.5, 1.5, 20), "metal", c.clone().multiplyScalar(tone), [bx, 0.9, 1.7]).add(new CylinderGeometry(0.64, 0.64, 0.13, 20), "metal", c.clone().multiplyScalar(tone * 1.2), [bx, 1.7, 1.7]).add(new TorusGeometry(0.13, 0.03, 6, 12), "metal", iron, [bx, 1.86, 1.7]);
  }
  group.add(kit.done());

  const bulb = new MeshBasicMaterial({ color: palette.lamp });
  const glass = new Mesh(new SphereGeometry(0.42, 18, 14), bulb);
  glass.position.set(x, 14.25, z);
  const halo = new MeshBasicMaterial({ map: glow(0.4), color: palette.lamp, transparent: true, depthWrite: false, blending: 2 });
  const shine = new Mesh(new PlaneGeometry(11, 11), halo);
  shine.position.set(x, 14.1, z + 0.6);
  group.add(glass, shine);
  return {
    group,
    hook,
    lampAt,
    mirror(on) {
      mirrors = on;
    },
    light(state) {
      const u = ink.uniforms;
      (u.ground?.value as Color).copy(state.ground);
      (u.sky?.value as Color).copy(state.sky);
      (u.fogInk?.value as Color).copy(state.fog);
      if (u.lampOn !== undefined) u.lampOn.value = state.lamp;
      if (u.rooms !== undefined) u.rooms.value = state.rooms;
      bulb.color.copy(palette.lamp).multiplyScalar(0.12 + state.lamp * 1.6);
      halo.color.copy(palette.lamp).multiplyScalar(state.lamp * 0.55);
    },
  };
}
