// =============================================================
// lib/room-stages.js
// =============================================================
// Draws the renovation of the home page: six pictures of one room,
// from one camera, and between each two of them a grey "time map".
// The map says WHEN every point changes (0 first, 1 last), so plaster
// spreads in arcs, paint goes up in roller strokes and the oak is laid
// block by block, instead of one picture fading into the next.
//
// Plain WebGL, no library: one rectangle and one small shader.
// How the pictures are made: design-samples/room2 in the project files.
// =============================================================

const VERTEX = `attribute vec2 p; varying vec2 v; void main(){ v = p * .5 + .5; gl_Position = vec4(p, 0., 1.); }`;

const FRAGMENT = `precision highp float;
varying vec2 v;
uniform sampler2D from, to, map;
uniform float t, soft, wet;
uniform vec4 crop;                        // part of the picture that is shown: x, y, width, height
void main() {
  vec2 q = crop.xy + vec2(v.x, 1. - v.y) * crop.zw;
  float start = texture2D(map, q).r * (1. - soft);
  float a = smoothstep(start, start + soft, t);
  vec3 c = mix(texture2D(from, q).rgb, texture2D(to, q).rgb, a);
  c *= 1. - wet * 4. * a * (1. - a);      // fresh plaster and paint are darker at the edge
  // A breath of film grain: plain walls would show bands otherwise
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .014;
  gl_FragColor = vec4(c, 1.);
}`;

// Per change: how soft its edge is, and how wet
const SOFT = [0.07, 0.022, 0.05, 0.07, 0.4];
const WET  = [0.16, 0.1, 0, 0, 0];
const RATIO = 1440 / 900;

/**
 * @param {HTMLCanvasElement} canvas
 * @returns {null | {
 *   setPicture(i: number, img: ImageBitmap | HTMLImageElement): void,
 *   setMap(i: number, img: ImageBitmap | HTMLImageElement): void,
 *   draw(progress: number, focus: number): void,
 *   dispose(): void }} null where WebGL is missing
 */
export function createRoom(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.bindAttribLocation(program, 0, "p");
  gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);

  const at = (name) => gl.getUniformLocation(program, name);
  const u = { t: at("t"), soft: at("soft"), wet: at("wet"), crop: at("crop") };
  ["from", "to", "map"].forEach((name, i) => gl.uniform1i(at(name), i));

  const pictures = [];
  const maps = [];

  function texture(img) {
    const tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE3); // a spare place, so the bound ones stay
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) {
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    }
    return tex;
  }

  return {
    setPicture(i, img) { pictures[i] = texture(img); },
    setMap(i, img) { maps[i] = texture(img); },

    // progress 0…5; focus 0…1: where a narrow frame looks, left to right
    draw(progress, focus) {
      const k = Math.min(4, Math.floor(progress));
      if (!pictures[k] || !pictures[k + 1] || !maps[k]) return;

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(canvas.clientWidth * dpr);
      const h = Math.round(canvas.clientHeight * dpr);
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);

      const shape = w / h;
      const cw = Math.min(1, shape / RATIO);
      const ch = Math.min(1, RATIO / shape);
      gl.uniform4f(u.crop, (1 - cw) * focus, (1 - ch) / 2, cw, ch);
      gl.uniform1f(u.t, progress - k);
      gl.uniform1f(u.soft, SOFT[k]);
      gl.uniform1f(u.wet, WET[k]);
      [pictures[k], pictures[k + 1], maps[k]].forEach((tex, i) => {
        gl.activeTexture(gl.TEXTURE0 + i);
        gl.bindTexture(gl.TEXTURE_2D, tex);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },

    dispose() {
      [...pictures, ...maps].forEach((tex) => tex && gl.deleteTexture(tex));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
