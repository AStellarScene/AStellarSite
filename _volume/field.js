import * as THREE from 'three';

export function createField(gl, fragments) {
  const renderer = new THREE.WebGLRenderer({ canvas: gl.canvas, context: gl });
  renderer.autoClear = false;
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    throw new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].join('\n'));
  };
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('a_pos', new THREE.Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2));
  geometry.setDrawRange(0, 3);
  const uniforms = {
    uRes: { value: new THREE.Vector2() },
    uFlow: { value: 0 }, uTime: { value: 0 }, uTide: { value: 0 }, uFade: { value: 1 },
    uMouse: { value: new THREE.Vector2() }, uVel: { value: new THREE.Vector2() },
    uWake: { value: new THREE.Vector2() }, uWakeStr: { value: 0 },
    uOn: { value: 0 }, uPool: { value: 0 },
    uRipples: { value: new Float32Array(24) },
    uDepth: { value: 0 }
  };
  function material(fragmentShader, glslVersion = null) {
    return new THREE.RawShaderMaterial({
      vertexShader: glslVersion === THREE.GLSL3 ? VERTEX.replace('attribute', 'in') : VERTEX,
      glslVersion, fragmentShader, uniforms, depthWrite: false, depthTest: false
    });
  }
  const materials = fragments.map(fragment => material(fragment));
  const triangle = new THREE.Mesh(geometry, materials[0]);
  triangle.frustumCulled = false;
  scene.add(triangle);

  function resize(rs, bounds) {
    const mobile = matchMedia('(max-width: 760px)').matches;
    const W = Math.max(1, bounds ? Math.floor(bounds.width)
      : Math.min(document.documentElement.clientWidth, 1360) - (mobile ? 40 : 56));
    const H = Math.max(1, Math.floor(bounds ? bounds.height
      : mobile ? innerHeight * 0.8 : Math.min(innerHeight * 0.84, 760)));
    const width = Math.max(2, Math.floor(W * rs));
    const height = Math.max(2, Math.floor(H * rs));
    uniforms.uRes.value.set(width, height);
    renderer.setSize(materials.length * width, height, false);
    return { W, H };
  }

  function draw() {
    const { x: width, y: height } = uniforms.uRes.value;
    for (let i = 0; i < materials.length; i++) {
      renderer.setViewport(i * width, 0, width, height);
      triangle.material = materials[i];
      renderer.render(scene, camera);
    }
  }

  function pass(shader, target) {
    renderer.setRenderTarget(target);
    triangle.material = shader;
    renderer.render(scene, camera);
  }

  return { uniforms, resize, draw, renderer, material, pass };
}
