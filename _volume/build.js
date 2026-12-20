import { readFileSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';
import { blueNoise } from './blue-noise.js';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

function between(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error(`Missing liquid source: ${start} ... ${end}`);
  return source.slice(from, to);
}

// Read the actual shipped program. Do not run the site generator or execute the page.
const home = read('../index.html');
const liquid = between(home, 'var canvas = document.getElementById("liquid");', '</script>');
function shader(name) {
  const array = between(liquid, `var ${name} = [`, '].join("\\n")');
  return Array.from(array.matchAll(/^\s*("(?:[^"\\]|\\.)*")/gm), m => JSON.parse(m[1])).join('\n');
}

const flat = shader('FRAG');
const warp = between(flat, 'vec2 qq =', '// Convergence:');
const domain = between(flat, 'vec2 uv =', '// Domain warp,');
const finish = between(flat, '// Soft edge', 'gl_FragColor =');
const volume = read('volume.glsl')
  .replace('#include <uniforms>', between(flat, 'precision highp', 'float hash('))
  .replace('#include <rotation>', between(flat, 'mat2 rot(', 'void main()'))
  .replace('#include <domain>', domain)
  .replace('#include <warp>', warp
    .replaceAll('fbm(sp +', 'fbm(z, sp +')
    .replace('fbm(sp * 2.3', 'fbm(z * 2.3, sp * 2.3'))
  .replace('#include <palette>', between(flat, '// Convergence:', '// Soft edge'))
  .replace('#include <finish>', finish);
// Give each independently advected fBm its own cache window. Only the window
// placement uses these velocities; the field still runs the original warp.
const velocities = Array.from(warp.matchAll(/(-?)t \* ([\d.]+)/g), m => Number(m[1] + m[2]));
let slots = 0;
const flightShader = between(volume, 'precision highp', '// Parallel rays')
  .replace('float noise(vec3 p)', 'float analyticNoise(vec3 p)')
  .replace('float fbm(float z, vec2 p)', 'float fbm(int slot, float z, vec2 p)')
  .replace('noise(vec3(p, z))', 'noise(vec3(p, z), slot, i)')
  .replaceAll('fbm(z', () => `fbm(${slots++}, z`)
  .replace('float fbm(', read('noise.glsl') + '\nfloat fbm(')
  + read('flight.glsl')
    .replace('#include <drifters>', between(domain, 'float t = uFlow;', '// The hand stirs.'))
    .replace('#include <interaction>', domain.slice(domain.indexOf('// The hand stirs.')));
// Density-first: split field() into fieldWarp (qq, rr, f — needed for
// extinction) and fieldShade (shimmer + palette — needed only for colour).
// The main loop shades only samples whose absorbed weight can matter, and
// the light pass never shades at all. Density and extinction are unchanged.
const splitAt = (source, marker) => {
  const at = source.indexOf(marker);
  if (at < 0) throw new Error(`Missing flight split point: ${marker}`);
  return at;
};
const fieldStart = splitAt(flightShader, 'vec4 field(vec2 p, vec2 sp, float rippleGlow, float z) {');
const fieldReturn = splitAt(flightShader, 'return vec4(col, f);');
const fieldEnd = flightShader.indexOf('}', fieldReturn) + 1;
const fieldBody = flightShader.slice(fieldStart, fieldEnd);
const shimmerAt = splitAt(fieldBody, 'float shimmer =');
const warpBody = fieldBody.slice(fieldBody.indexOf('{') + 1, shimmerAt).trim();
const shadeBody = fieldBody.slice(shimmerAt, fieldBody.indexOf('return vec4(col, f);')).trim();
const shimmerLine = shadeBody.slice(0, shadeBody.indexOf('\n'));
const gatedShimmer = shimmerLine.replace('float shimmer =', 'float shimmer = doShimmer ?')
  .replace(/;\s*$/, ' : 0.5;');
const splitField = [
  'struct FieldWarp { vec2 qq; vec2 rr; float f; };',
  'FieldWarp fieldWarp(vec2 sp, float z) {',
  warpBody,
  '  return FieldWarp(qq, rr, f);',
  '}',
  'vec3 fieldShade(vec2 p, vec2 sp, FieldWarp w, float rippleGlow, float z, bool doShimmer) {',
  '  float t = uFlow;',
  '  vec2 qq = w.qq; vec2 rr = w.rr; float f = w.f;',
  gatedShimmer,
  shadeBody.slice(shimmerLine.length).trim(),
  '  return col;',
  '}',
].join('\n');
const flightShaderSplit = flightShader.slice(0, fieldStart) + splitField + flightShader.slice(fieldEnd);
if (slots !== 6 || velocities.length !== slots * 2 || !velocities.every(Number.isFinite)) {
  throw new Error('The flight cache expects six independently moving noise domains.');
}
const resolveShader = read('resolve.glsl').replace('#include <finish>', finish);
const blue = blueNoise();
const lattice = `precision highp float;
uniform vec2 uCenters[30];
out vec4 result;
${between(volume, 'float hash(', 'float fbm(')}
void main() {
  vec2 block = floor(gl_FragCoord.xy / vec2(1024.0, 512.0));
  int slot = int(block.x + 2.0 * block.y);
  vec2 tile = mod(floor(gl_FragCoord.xy / 64.0), vec2(16.0, 8.0));
  float layer = tile.x + 16.0 * tile.y + 4.0;
  int octave = min(4, int(floor(log2(layer + 0.5))) - 2);
  float z = layer - 5.0 * float(1 << octave);
  vec2 p = mod(floor(gl_FragCoord.xy), 64.0) - 32.0 + uCenters[slot * 5 + octave];
  result = vec4(noise(vec3(p, z)), noise(vec3(p, z + 1.0)), 0.0, 1.0);
}`;

// Share the hero's simulation, including the accumulated (not wall-clock) flow.
// Both halves of the review canvas address the same pointer space.
const simulation = between(liquid, 'var W = 0', 'function resize()');
function liveStudy(name, pointerX, pointerY = '(e.clientY - r.top) / r.height * H') {
  const events = between(liquid, 'heroEl.addEventListener("pointermove"', 'function frame(now)')
    .replaceAll('e.clientX - r.left', pointerX)
    .replaceAll('e.clientY - r.top', pointerY);
  const frame = between(read('review.js'), '// @advance', '    render();');
  return read(`${name}.js`)
    .replace('// @liquid-frame', frame)
    .replace('// @simulation', simulation)
    .replace('// @events', events)
    .replace('// @advance', between(liquid, 'var dt = lastTs', 'gl.uniform2f(U.uRes'));
}
const comparison = liveStudy('review', '((e.clientX - r.left) * 2 / r.width % 1) * W');
const flight = liveStudy('flight', '(e.clientX - r.left) / r.width * W');
const tide = between(liquid, 'simT += dt * speedScale;', '/* Hand: heavy');
const morph = read('morph.js').replace('// @tide', tide);
const homepage = liveStudy('preview',
  'expanded ? W / 2 + (e.clientX - r.left - r.width / 2) * H / r.height : e.clientX - r.left',
  'expanded ? (e.clientY - r.top) * H / r.height : e.clientY - r.top')
  .replace('Math.max(window.scrollY /', 'Math.max((fullscreen() ? 0 : window.scrollY) /')
  .replace('// @morph-state', () => between(morph, 'function advance(', 'function firstTurningPoints()'));

async function compile(name, entry, fragment) {
  const scale = between(liquid, 'var rs =', '; // soft liquid') + ';';
  const bundle = await build({
    stdin: {
      contents: entry.replace('// @render-scale', scale),
      resolveDir: process.cwd(),
      sourcefile: `${name}.js`
    },
    define: {
      VERTEX: JSON.stringify(shader('VERT')),
      FLAT: JSON.stringify(flat),
      VOLUME: JSON.stringify(fragment),
      LATTICE: JSON.stringify(lattice),
      VELOCITIES: JSON.stringify(velocities),
      BLUE_NOISE: JSON.stringify(blue),
      FLIGHT: JSON.stringify(flightShaderSplit),
      RESOLVE: JSON.stringify(resolveShader)
    },
    bundle: true,
    // Escape multiline GLSL as strings so the minified artifact retains
    // the shader text without emitting its whitespace as source lines.
    supported: { 'template-literal': false },
    minify: true,
    write: false
  });
  return bundle.outputFiles[0].text;
}

async function study(name, entry, fragment, output) {
  const script = await compile(name, entry, fragment);
  writeFileSync(output, read(`${name}.html.in`).replace('<!-- bundle -->', () => `<script>${script}</script>`));
}

const hero = await compile('preview', homepage, volume);
writeFileSync('../liquid-hero.js', `/*!\n${read('node_modules/three/LICENSE')}*/\n${hero}`);
writeFileSync('preview.html', home.replace('<head>', '<head>\n<base href="../">\n<meta name="robots" content="noindex">'));

const rightPane = volume.replace('gl_FragCoord.xy / uRes', '(gl_FragCoord.xy - vec2(uRes.x, 0.0)) / uRes');
await study('review', comparison, rightPane, 'stage-1.html');
await study('morph', morph, volume, 'stage-2.html');
await study('flight', flight, volume, 'stage-3.html');

const auditionBundle = await build({
  entryPoints: ['audition.js'],
  bundle: true,
  minify: true,
  write: false
});
writeFileSync('audition.html', read('audition.html.in').replace('<!-- bundle -->', () => `<script>${auditionBundle.outputFiles[0].text}</script>`));
