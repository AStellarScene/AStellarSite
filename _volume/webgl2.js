// WebGL2 context request with HDR display detection.
//
// Browsers differ: Chrome rejects colorSpace 'hdr', WebKit accepts it but
// only produces a float backbuffer when an HDR display is attached.
// So: try 'hdr', then 'display-p3', then default — and only trust 'hdr'
// after a probe draw of a value above 1.0 reads back above 1.0 as float.
// On a non-HDR display the probe fails and the LDR path is used unchanged.

let probeCache = null;

function probeHdrBackbuffer() {
  if (probeCache !== null) return probeCache;
  probeCache = false;
  try {
    const test = document.createElement('canvas');
    test.width = test.height = 4;
    const gl = test.getContext('webgl2', { alpha: false, colorSpace: 'hdr' });
    if (!gl) return false;
    const vs = gl.createShader(gl.VERTEX_SHADER);
    gl.shaderSource(vs, '#version 300 es\nin vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }');
    gl.compileShader(vs);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    gl.shaderSource(fs, '#version 300 es\nprecision highp float; out vec4 o; void main(){ o = vec4(2.0, 1.5, 0.5, 1.0); }');
    gl.compileShader(fs);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.useProgram(prog);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.viewport(0, 0, 4, 4);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const out = new Float32Array(16);
    gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.FLOAT, out);
    probeCache = gl.getError() === gl.NO_ERROR && out[0] > 1.5;
  } catch {
    probeCache = false;
  }
  return probeCache;
}

// Returns { gl, hdr, colorSpace } or null. `hdr` means the drawing buffer
// was probed as a float HDR backbuffer; callers should then render the
// final pass in linear HDR (no gamma/ACES clamp).
export function requestWebGL2(canvas) {
  const base = { alpha: false, antialias: false, depth: false, stencil: false };
  // ?hdrtest forces the HDR-display path for shader verification on
  // non-HDR displays; the probe result is ignored.
  const forceHdr = new URLSearchParams(location.search).has('hdrtest');
  const wantHdr = forceHdr || probeHdrBackbuffer();
  const attempts = wantHdr ? ['hdr', 'display-p3', undefined] : ['display-p3', undefined];
  for (const colorSpace of attempts) {
    try {
      const gl = canvas.getContext('webgl2', colorSpace ? { ...base, colorSpace } : base);
      if (gl) return { gl, hdr: colorSpace === 'hdr' || forceHdr, colorSpace };
    } catch {
      // Invalid enum (e.g. 'hdr' in Chrome): the canvas stays usable.
    }
  }
  return null;
}
