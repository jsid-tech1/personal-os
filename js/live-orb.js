/* Personal OS — matte cymatic orb for Live.
   A small WebGL surface whose interference pattern follows the Live phase:
   quiet at rest, rippling while listening, faster while thinking, pink while
   speaking. Falls back silently to the CSS pixels when WebGL is unavailable. */
(function () {
  "use strict";
  const POS = window.POS = window.POS || {};
  if (POS.liveOrb) return;

  const VERTEX = `attribute vec2 a_pos; varying vec2 v_uv;
void main() { v_uv = a_pos; gl_Position = vec4(a_pos, 0.0, 1.0); }`;

  const FRAGMENT = `
precision mediump float;
varying vec2 v_uv;
uniform float u_phase, u_rot, u_k, u_low, u_mid, u_high, u_energy, u_isDark, u_speaking;

float fieldH(vec2 p) {
  float r = length(p) + 1e-5;
  float theta = atan(p.y, p.x);
  float ca = cos(u_rot), sa = sin(u_rot);
  vec2 pr = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

  // Four emitters in the Personal OS 2x2 mosaic.
  float d = 0.135 + 0.028 * u_low;
  float h = 0.0;
  h += (0.25 + 0.14 * u_low)  * cos(u_k * length(pr - vec2(-d, -d)) - u_phase);
  h += (0.25 + 0.14 * u_mid)  * cos(u_k * length(pr - vec2( d, -d)) - u_phase + 0.22);
  h += (0.25 + 0.14 * u_mid)  * cos(u_k * length(pr - vec2(-d,  d)) - u_phase + 0.44);
  h += (0.25 + 0.14 * u_high) * cos(u_k * length(pr - vec2( d,  d)) - u_phase + 0.66);

  // Refined five-fold symmetry plus a delicate second harmonic.
  float angMask = smoothstep(0.04, 0.34, r);
  h += (0.20 + 0.24 * u_mid) * angMask * cos(u_k * 0.94 * r - u_phase * 0.72) * cos(5.0 * theta + u_rot * 1.3);
  h += 0.08 * angMask * sin(u_k * 1.85 * r - u_phase * 1.1) * cos(4.0 * theta - u_rot);
  return h;
}

void main() {
  vec2 p = v_uv;
  float r = length(p);
  float h = fieldH(p);

  // Matte surface sculpting, with no plastic specular glare.
  float eps = 0.012;
  float gx = (fieldH(p + vec2(eps, 0.0)) - h) / eps;
  float gy = (fieldH(p + vec2(0.0, eps)) - h) / eps;
  float softTilt = clamp((-gx * 0.5 + gy * 0.5) * 0.05, -0.08, 0.10);

  float wave = 0.5 + 0.5 * cos(h * 3.0);
  float crest = pow(clamp(wave, 0.0, 1.0), 1.65);
  float coreDepth = exp(-4.2 * h * h) * 0.24;
  float val = clamp(crest * 0.84 + coreDepth + softTilt * crest, 0.0, 1.0);

  // Seamless Gaussian plus smoothstep edge falloff.
  float falloff = exp(-(r * r) * 2.1) * smoothstep(0.98, 0.36, r);
  float intensity = val * falloff * (0.50 + 0.50 * u_energy);

  // Ultra-fine matte paper grain.
  float grain = (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.022;

  vec3 color;
  if (u_isDark > 0.5) {
    vec3 bg = vec3(0.094, 0.102, 0.106);        // panel ink
    vec3 trough = vec3(0.067, 0.086, 0.075);    // sunken depth
    vec3 sage = vec3(0.400, 0.490, 0.337);      // #667d56
    vec3 lime = vec3(0.843, 0.875, 0.557);      // #d7df8e
    vec3 ivory = vec3(0.922, 0.933, 0.784);     // #ebeec8
    vec3 pink = vec3(0.831, 0.388, 0.533);      // #d46388

    vec3 fg = mix(sage, lime, crest);
    fg = mix(fg, ivory, pow(crest, 3.0) * 0.45);

    float pinkWave = 0.5 + 0.5 * sin(r * 4.5 - u_phase * 0.7);
    fg = mix(fg, pink, u_speaking * 0.42 * smoothstep(0.14, 0.78, r) * pinkWave);

    float troughAlpha = (1.0 - val) * falloff * 0.45 * u_energy;
    vec3 baseCol = mix(bg, trough, troughAlpha);
    color = mix(baseCol, fg, intensity);
  } else {
    vec3 bg = vec3(0.949, 0.949, 0.933);        // panel paper
    vec3 mist = vec3(0.902, 0.914, 0.886);      // #e6e9e2
    vec3 sage = vec3(0.478, 0.561, 0.490);      // #7a8f7d
    vec3 forest = vec3(0.173, 0.271, 0.204);    // #2c4534
    vec3 deepInk = vec3(0.106, 0.176, 0.129);   // #1b2d21
    vec3 pink = vec3(0.702, 0.231, 0.388);      // #b33b63

    vec3 fg = mix(sage, forest, crest);
    fg = mix(fg, deepInk, pow(crest, 2.8) * 0.40);

    float pinkWave = 0.5 + 0.5 * sin(r * 4.5 - u_phase * 0.7);
    fg = mix(fg, pink, u_speaking * 0.42 * smoothstep(0.14, 0.78, r) * pinkWave);

    float troughAlpha = (1.0 - val) * falloff * 0.35 * u_energy;
    vec3 baseCol = mix(bg, mist, troughAlpha);
    color = mix(baseCol, fg, intensity * 0.86);
  }

  // Keep the wave field only; the panel shows through the silence between crests.
  float alpha = clamp(intensity * 1.55, 0.0, 1.0);
  gl_FragColor = vec4(clamp(color + grain, 0.0, 1.0), alpha);
}`;

  const PHASES = new Set(["intro", "ready", "listening", "hearing", "thinking", "speaking", "ended", "error"]);
  const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  function create(canvas, { phase = "intro" } = {}) {
    if (!canvas) return null;
    let gl;
    try {
      gl = canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: false, powerPreference: "low-power" });
    } catch { return null; }
    if (!gl) return null;

    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    if (!vertex || !fragment) return null;

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uniform = {};
    ["u_phase", "u_rot", "u_k", "u_low", "u_mid", "u_high", "u_energy", "u_isDark", "u_speaking"]
      .forEach((name) => { uniform[name] = gl.getUniformLocation(program, name); });

    let name = PHASES.has(phase) ? phase : "intro";
    let dead = false;
    let frame = 0;
    let last = performance.now();
    let phaseValue = 0;
    let rotation = 0;
    let k = 23;
    let energy = 0.42;
    let speaking = 0;
    const bands = [0.14, 0.12, 0.10];

    const isDark = () => document.documentElement.dataset.theme === "dark";
    const reduced = reducedMotion();

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.max(1, Math.round((canvas.clientWidth || 200) * dpr));
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = size;
        canvas.height = size;
        gl.viewport(0, 0, size, size);
      }
    }

    function target(now) {
      if (name === "listening" || name === "hearing" || name === "speaking") {
        const syllable = Math.max(0, Math.sin(now * 0.006) * 0.45 + Math.sin(now * 0.013) * 0.3 + 0.4);
        const lift = name === "hearing" ? 0.12 : 0;
        return {
          bands: [0.25 + syllable * 0.55 + lift, 0.22 + syllable * 0.65 + lift, 0.18 + syllable * 0.55 + lift],
          energy: Math.min(1, 0.48 + (syllable + lift) * 0.42),
          k: 28 + (syllable + lift) * 14,
          speaking: name === "speaking" ? 1 : 0,
          speed: name === "speaking" ? 1.8 + energy * 2.4 : 1.8 + energy * 1.8,
          spin: 0.16 + (name === "hearing" ? 0.1 : 0),
        };
      }
      if (name === "thinking") {
        return {
          bands: [0.35 + 0.12 * Math.sin(now * 0.003), 0.42, 0.30],
          energy: 0.62, k: 30, speaking: 0, speed: 2.4, spin: 0.5,
        };
      }
      if (name === "ended" || name === "error") {
        return { bands: [0.06, 0.05, 0.04], energy: 0.18, k: 19, speaking: 0, speed: 0.5, spin: 0.03 };
      }
      return { bands: [0.14, 0.12, 0.10], energy: 0.42, k: 23, speaking: 0, speed: 1, spin: 0.12 };
    }

    function draw(now, still = false) {
      resize();
      const dt = still ? 0 : Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      const next = target(now);

      bands.forEach((value, index) => {
        const rate = 1 - Math.exp(-(next.bands[index] > value ? 20 : 6.5) * dt);
        bands[index] += (next.bands[index] - value) * rate;
      });
      const slow = 1 - Math.exp(-4.5 * dt);
      energy += (next.energy - energy) * slow;
      k += (next.k - k) * slow;
      speaking += (next.speaking - speaking) * slow;
      phaseValue += dt * next.speed;
      rotation += dt * next.spin;

      gl.uniform1f(uniform.u_phase, phaseValue);
      gl.uniform1f(uniform.u_rot, rotation);
      gl.uniform1f(uniform.u_k, k);
      gl.uniform1f(uniform.u_low, bands[0]);
      gl.uniform1f(uniform.u_mid, bands[1]);
      gl.uniform1f(uniform.u_high, bands[2]);
      gl.uniform1f(uniform.u_energy, energy);
      gl.uniform1f(uniform.u_isDark, isDark() ? 1 : 0);
      gl.uniform1f(uniform.u_speaking, speaking);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    function loop(now) {
      if (dead) return;
      if (!document.hidden) draw(now);
      frame = requestAnimationFrame(loop);
    }

    function redraw() {
      if (!dead) draw(performance.now(), true);
    }

    const theme = new MutationObserver(() => { if (reduced) redraw(); });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    if (reduced) redraw();
    else frame = requestAnimationFrame(loop);

    return {
      setPhase(next) {
        name = PHASES.has(next) ? next : "intro";
        if (reduced) redraw();
      },
      destroy() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(frame);
        theme.disconnect();
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        const lose = gl.getExtension("WEBGL_lose_context");
        if (lose) lose.loseContext();
      },
    };
  }

  POS.liveOrb = { create };
})();
