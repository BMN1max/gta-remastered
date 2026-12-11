/* GTA Remastered — sky, clouds and image-based lighting.
   The sky is a shader dome (no texture downloads). The same dome is baked once into a
   PMREM environment map so glass, car paint and water reflect the actual sky. */

export const SUN_DIR = [-0.55, 0.58, 0.6];

const VERT = `
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww * vec4(1.0, 1.0, 1.0, 1.0);
  gl_Position.z = p.w * 0.9999;
}`;

const FRAG = `
uniform vec3 sunDir;
uniform float time;
uniform float cloudiness;
varying vec3 vDir;
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 7.1; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0., 1.);
  vec3 horizon = vec3(.78,.88,.92), mid = vec3(.42,.66,.86), zen = vec3(.14,.38,.70);
  vec3 c = mix(horizon, mid, smoothstep(0., .22, h));
  c = mix(c, zen, smoothstep(.18, .85, h));
  float s = max(dot(d, normalize(sunDir)), 0.);
  c += vec3(1., .80, .52) * (pow(s, 900.) * 4. + pow(s, 14.) * .22 + pow(s, 3.) * .06);
  if (d.y > 0.02) {
    vec2 uv = d.xz / (d.y + .12) * 1.6 + vec2(time * .004, time * .0015);
    float n = fbm(uv);
    float cov = smoothstep(.50 - cloudiness * .18, .78, n) * smoothstep(.02, .22, d.y);
    vec3 cc = mix(vec3(.80,.84,.88), vec3(1.), smoothstep(.45, .85, n));
    cc *= .86 + .3 * pow(s, 2.);
    c = mix(c, cc, cov * .88);
  }
  if (d.y < 0.) c = mix(horizon, vec3(.30,.50,.58), clamp(-d.y * 5., 0., 1.));
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky(THREE, cloudiness = 0.4) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { sunDir: { value: new THREE.Vector3(...SUN_DIR).normalize() }, time: { value: 0 }, cloudiness: { value: cloudiness } },
    side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

/* Bakes the sky into a prefiltered cube map. Returns the texture (or null if unsupported). */
export function createSkyEnvironment(THREE, renderer) {
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    const s = new THREE.Scene();
    const sky = createSky(THREE, 0.35);
    sky.scale.setScalar(50);
    s.add(sky);
    const rt = pm.fromScene(s, 0.02, 0.1, 100);
    pm.dispose();
    sky.geometry.dispose(); sky.material.dispose();
    return rt.texture;
  } catch (e) {
    console.warn('Environment map unavailable; falling back to hemisphere lighting.', e);
    return null;
  }
}
