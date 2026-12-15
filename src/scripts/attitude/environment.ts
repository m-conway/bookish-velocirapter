import { BufferGeometry, Float32BufferAttribute, Mesh, Scene, ShaderMaterial, Color } from 'three';

// A single full-screen triangle avoids seams and finite terrain boundaries.
// The vertex shader back-projects through the actual camera intrinsics.
// The view is a pure rotation, so a row vector times viewMatrix gives R d.
export function environment() {
  const scene = new Scene();
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1,-1,0, 3,-1,0, -1,3,0], 3));
  const uniforms = {
    paper: { value: new Color() }, ink: { value: new Color() }, density: { value: 1 },
  };
  const material = new ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec3 direction;
      void main() {
        vec2 scale = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        direction = vec3(position.xy / scale, -1.) * mat3(viewMatrix);
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 paper, ink;
      uniform float density;

      void main() {
        // Unnormalised y is affine in pixels, including at ±90° bank.
        // The sign of y alone selects sky or ground. At vertical pitch
        // the gradient vanishes and the horizon is outside the viewport.
        vec2 gradient = vec2(dFdx(direction.y), dFdy(direction.y));
        float below = -direction.y / max(length(gradient) * density, 1.e-6);
        float horizon = 1. - smoothstep(.18, 1.12, abs(below));

        // Eye 850 m above a flat, north/east-aligned 800 m grid.
        // Intersect the Earth ray with y = −850. Suppress subpixel cells
        // and fade into the distance before the divide becomes singular.
        float down = max(-direction.y, .001);
        vec2 grid = (850. / 800.) * direction.xz / down;
        vec2 dx = dFdx(grid), dy = dFdy(grid);
        vec2 footprint = max(sqrt(dx*dx + dy*dy) * density, vec2(.0001));
        vec2 dist = abs(fract(grid - .5) - .5) / footprint;
        vec2 lines = (1. - smoothstep(vec2(.0), vec2(1.), dist))
          * (1. - smoothstep(vec2(.07), vec2(.28), footprint));
        float lattice = max(lines.x, lines.y) * smoothstep(.03, .27, down / length(direction));
        float ground = smoothstep(-.5, .5, below) * (.038 + .23 * lattice);
        // Palette inputs are sRGB, as are the adjacent canvas strokes.
        gl_FragColor = vec4(mix(paper, ink, mix(ground, .87, horizon)), 1.);
      }`,
  });
  const sky = new Mesh(geometry, material);
  sky.frustumCulled = false;
  scene.add(sky);
  return { scene, uniforms };
}
