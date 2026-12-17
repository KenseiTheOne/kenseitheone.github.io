import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// Runs before bloom. One NaN or Infinity pixel (a zero-length normal, a bad pow) gets blurred by
// the bloom mip chain into a flashing black square; this replaces such pixels with black and caps
// very bright ones so bloom stays stable.
export function createSanitizePass() {
  return new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      varying vec2 vUv;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        if (any(isnan(c)) || any(isinf(c))) c = vec4(0.0, 0.0, 0.0, 1.0);
        c.rgb = clamp(c.rgb, 0.0, 32.0);
        gl_FragColor = c;
      }`,
  });
}
