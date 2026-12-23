// Soft fur: the same skin drawn a few times, each a little further out, and thinner the further it goes.
import { BufferAttribute, type BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3 } from "three";

export type Fur = { mesh: InstancedMesh; sway: Vector3; layers(count: number): void };

const STRANDS = /* glsl */ `
float furHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
`;

/** `long`: how long the hair is at each point, 0 to 1. A place under a coat has none. */
export function fur(shape: BufferGeometry, colours: Float32Array, long: Float32Array, length: number, max: number, density = 46): Fur {
  shape.setAttribute("color", new BufferAttribute(colours, 3));
  shape.setAttribute("furLong", new BufferAttribute(long, 1));
  const sway = new Vector3();
  const uniforms = { uShells: { value: max - 1 }, uLength: { value: length }, uSway: { value: sway }, uDensity: { value: density }, uRim: { value: new Color(0.55, 0.42, 0.34) } };
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, envMapIntensity: 0.5 });
  material.alphaToCoverage = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>
        attribute float furLong; uniform float uShells; uniform float uLength; uniform vec3 uSway; varying vec3 vBase; varying float vShell; varying float vLong;`)
      .replace("#include <begin_vertex>", `float shell = uShells < .5 ? 0. : float(gl_InstanceID) / uShells;
        float hair = uLength * furLong;
        vec3 transformed = position + objectNormal * hair * shell + (vec3(0., -.55, 0.) + uSway) * hair * shell * shell;
        vBase = position; vShell = shell; vLong = furLong;`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uDensity; uniform vec3 uRim; varying vec3 vBase; varying float vShell; varying float vLong; ${STRANDS}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec3 strand = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6) * vBase * uDensity; vec3 cell = floor(strand); float own = furHash(cell + 7.);
        vec3 off = fract(strand) - .5 - (vec3(furHash(cell + 3.), furHash(cell + 11.), furHash(cell + 19.)) - .5) * .5;
        float tall = .45 + .55 * own;
        float thin = 1. - length(off) * 1.25;
        float keep = vShell < .01 ? 1. : smoothstep(-.08, .1, thin * tall * 1.25 - vShell);
        if (keep < .02 || (vShell > .01 && vLong < .03)) discard;
        diffuseColor.a = keep;
        diffuseColor.rgb *= mix(mix(1., .5, vLong), 1.22, vShell) * (.86 + .28 * own);`)
      .replace("#include <opaque_fragment>", `float edge = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
        outgoingLight += uRim * edge * (.15 + .85 * vShell) * dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(.6));
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "fur";
  const mesh = new InstancedMesh(shape, material, max);
  const same = new Matrix4();
  for (let n = 0; n < max; n += 1) mesh.setMatrixAt(n, same);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  // The shadow needs the skin once, not every layer of hair.
  const shade = new Mesh(shape, new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  shade.castShadow = true;
  mesh.add(shade);
  return {
    mesh,
    sway,
    layers(count) {
      const n = Math.max(1, Math.min(max, Math.round(count)));
      mesh.count = n;
      uniforms.uShells.value = n - 1;
    },
  };
}
