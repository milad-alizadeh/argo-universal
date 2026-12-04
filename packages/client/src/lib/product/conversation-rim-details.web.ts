const dustLimit = 64;
const rippleCount = 44;
const instanceCount = dustLimit + rippleCount;
const fields = 6;
const secondsPerStep = 1 / 60;
const framesPerSecond = 60;
const millisecondsPerSecond = 1000;
const maxCatchUp = 0.1;
const dustThreshold = 0.16;
const maxSpecksPerSecond = 62;
const backingScale = 0.8;

const vertex = `#version 300 es
precision highp float;
layout(location=0) in vec4 speck;
layout(location=1) in vec2 lifetime;
layout(location=2) in vec2 corner;
uniform vec2 size;
uniform float elapsed;
uniform float fraction;
uniform float stepSeconds;
uniform float phase;
uniform float speech;
out vec2 local;
out vec4 tint;

vec3 edgeColour(float along) {
  vec3 blue = vec3(0.44, 0.66, 1.0);
  vec3 pink = vec3(0.93, 0.38, 0.67);
  vec3 gold = vec3(1.0, 0.66, 0.29);
  float t = fract(along);
  return t < 0.34 ? mix(blue, pink, smoothstep(0.0, 0.34, t))
    : t < 0.65 ? mix(pink, gold, smoothstep(0.34, 0.65, t))
    : mix(gold, blue, smoothstep(0.65, 1.0, t));
}

void main() {
  vec2 centre;
  vec2 extent;

  if (gl_InstanceID < ${dustLimit}) {
    float from = max(0.0, (elapsed - speck.x) / lifetime.x);
    float to = from + stepSeconds / lifetime.x;
    float age = mix(from, to, fraction);

    if (age >= 1.0 || lifetime.y == 0.0) {
      gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
      local = vec2(0.0);
      tint = vec4(0.0);
      return;
    }

    float drift = mix(sin(from * 5.0 + speck.y * 31.0),
                      sin(to * 5.0 + speck.y * 31.0), fraction) * 2.4;
    centre = vec2(speck.y * size.x + drift, size.y - 7.0 - age * speck.z);
    extent = vec2(speck.w + 0.55);
    tint = vec4(1.0, 1.0, 1.0, lifetime.y * pow(1.0 - age, 1.35));
  } else {
    float order = (float(gl_InstanceID - ${dustLimit}) + 0.5) / ${rippleCount}.0;
    float perimeter = 2.0 * (size.x + size.y);
    float crest = sin(phase - order * 50.265 + sin(order * 81.0) * 0.3);
    float at = fract(order + 0.008 * crest * speech) * perimeter;
    float depth = 2.0 + (0.5 + crest * 0.5) * (3.0 + speech * 6.0);
    float length = min(52.0, perimeter / ${rippleCount}.0 * 0.55);
    bool vertical = false;

    if (at < size.x) {
      centre = vec2(at, depth);
    } else if (at < size.x + size.y) {
      centre = vec2(size.x - depth, at - size.x);
      vertical = true;
    } else if (at < size.x * 2.0 + size.y) {
      centre = vec2(size.x * 2.0 + size.y - at, size.y - depth);
    } else {
      centre = vec2(depth, perimeter - at);
      vertical = true;
    }

    vec2 oval = vec2(length, 5.0 + 3.5 * speech);
    extent = vertical ? oval.yx : oval;
    tint = vec4(edgeColour(order), 0.09 + 0.05 * speech);
  }

  local = corner;
  vec2 pixel = centre + corner * extent;
  gl_Position = vec4(pixel.x / size.x * 2.0 - 1.0, 1.0 - pixel.y / size.y * 2.0, 0.0, 1.0);
}
`;

const fragment = `#version 300 es
precision mediump float;
in vec2 local;
in vec4 tint;
out vec4 outColour;

void main() {
  float radius = length(local);
  float alpha = tint.a * (1.0 - smoothstep(0.18, 1.0, radius));
  outColour = vec4(tint.rgb * alpha, alpha);
}
`;

interface Geometry {
  width: number;
  height: number;
}

interface Details {
  resize: (width: number, height: number) => void;
  draw: (now: number, speech: number) => void;
  dispose: () => void;
}

function compile(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);

  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;

  gl.deleteShader(shader);

  return null;
}

function makeProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vs = compile(gl, gl.VERTEX_SHADER, vertex);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();

  if (vs && fs && program) {
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
  }

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (program && gl.getProgramParameter(program, gl.LINK_STATUS))
    return program;

  gl.deleteProgram(program);

  return null;
}

class Specks {
  public readonly data = new Float32Array(instanceCount * fields);
  public time = 0;
  public accumulator = 0;
  public lastFrame = 0;
  private carry = 0;
  private cursor = 0;
  private dirty = true;
  private newestDeath = 0;

  public advance(now: number, strength: number, height: number): boolean {
    if (!this.lastFrame) this.lastFrame = now;

    this.accumulator += Math.min(
      maxCatchUp,
      (now - this.lastFrame) / millisecondsPerSecond,
    );
    this.lastFrame = now;
    const raised = Math.max(
      0,
      (strength - dustThreshold) / (1 - dustThreshold),
    );
    const rate = maxSpecksPerSecond * raised * raised;

    while (this.accumulator >= secondsPerStep) {
      this.time += secondsPerStep;
      this.accumulator -= secondsPerStep;
      this.carry += rate * secondsPerStep;

      if (this.carry >= 1) {
        this.carry--;
        this.spawn(height, strength);
      }
    }

    const changed = this.dirty;

    this.dirty = false;

    return changed;
  }

  public get visible(): boolean {
    return this.time < this.newestDeath;
  }

  private spawn(height: number, strength: number): void {
    const offset = this.cursor * fields;

    this.cursor = (this.cursor + 1) % dustLimit;

    if (this.time < (this.data[offset] ?? 0) + (this.data[offset + 4] ?? 0))
      return;

    const lifetime = 1.05 + 1.15 * Math.random();
    const range = Math.random();
    const maxRise = Math.max(0, height / 3 - 35);

    this.data[offset] = this.time;
    this.data[offset + 1] = 0.025 + 0.95 * Math.random();
    this.data[offset + 2] = 35 + maxRise * range * range;
    this.data[offset + 3] = 0.64 + 0.51 * Math.random();
    this.data[offset + 4] = lifetime;
    this.data[offset + 5] =
      Math.min(1, 0.62 + strength * 0.42) * (0.78 + 0.22 * Math.random());
    this.newestDeath = Math.max(this.newestDeath, this.time + lifetime);
    this.dirty = true;
  }
}

class DetailPass implements Details {
  private readonly canvas: HTMLCanvasElement;
  private readonly size: Geometry = { width: 1, height: 1 };
  private readonly life = new Specks();
  private readonly uniforms;
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly buffer: WebGLBuffer;
  private readonly quad: WebGLBuffer;
  private phase = 0;
  private last = 0;
  private repainted = false;
  private dirty = true;

  public constructor(
    canvas: HTMLCanvasElement,
    setup: {
      gl: WebGL2RenderingContext;
      program: WebGLProgram;
      buffer: WebGLBuffer;
      quad: WebGLBuffer;
    },
  ) {
    this.canvas = canvas;
    this.gl = setup.gl;
    this.program = setup.program;
    this.buffer = setup.buffer;
    this.quad = setup.quad;
    this.uniforms = {
      size: this.gl.getUniformLocation(this.program, 'size'),
      elapsed: this.gl.getUniformLocation(this.program, 'elapsed'),
      step: this.gl.getUniformLocation(this.program, 'stepSeconds'),
      fraction: this.gl.getUniformLocation(this.program, 'fraction'),
      phase: this.gl.getUniformLocation(this.program, 'phase'),
      speech: this.gl.getUniformLocation(this.program, 'speech'),
    };
    this.bind();
  }

  private bind(): void {
    const { gl } = this;
    const floatBytes = Float32Array.BYTES_PER_ELEMENT;

    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.life.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, fields * floatBytes, 0);
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(
      1,
      2,
      gl.FLOAT,
      false,
      fields * floatBytes,
      4 * floatBytes,
    );
    gl.vertexAttribDivisor(1, 1);
    gl.uniform1f(this.uniforms.step, secondsPerStep);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  public resize(width: number, height: number): void {
    const { canvas, gl, size } = this;

    size.width = width;
    size.height = height;
    canvas.width = Math.max(1, Math.round(width * backingScale));
    canvas.height = Math.max(1, Math.round(height * backingScale));
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(this.uniforms.size, width, height);
    this.dirty = true;
  }

  public draw(now: number, speech: number): void {
    if (this.gl.isContextLost()) return;

    const delta = this.last ? now - this.last : 0;

    if (this.last && delta < millisecondsPerSecond / framesPerSecond - 1)
      return;

    this.last = now;
    const updated = this.life.advance(now, speech, this.size.height);
    const moving = speech > 0 || this.life.visible;

    this.phase +=
      Math.min(delta / millisecondsPerSecond, maxCatchUp) * speech * 2.6;

    if (moving || this.repainted || this.dirty) this.paint(speech, updated);

    this.repainted = moving;
    this.dirty = false;
  }

  private paint(speech: number, updated: boolean): void {
    const { gl, life, uniforms } = this;

    if (updated) gl.bufferSubData(gl.ARRAY_BUFFER, 0, life.data);

    gl.uniform1f(uniforms.elapsed, life.time);
    gl.uniform1f(uniforms.fraction, life.accumulator / secondsPerStep);
    gl.uniform1f(uniforms.speech, speech);
    gl.uniform1f(uniforms.phase, this.phase);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, instanceCount);
  }

  public dispose(): void {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteBuffer(this.quad);
    this.gl.deleteProgram(this.program);
  }
}

export function createRimDetails(canvas: HTMLCanvasElement): Details | null {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
  });

  if (!gl) return null;

  const program = makeProgram(gl);
  const buffer = gl.createBuffer();

  const quad = gl.createBuffer();

  if (program && buffer && quad)
    return new DetailPass(canvas, { gl, program, buffer, quad });

  gl.deleteProgram(program);
  gl.deleteBuffer(buffer);
  gl.deleteBuffer(quad);

  return null;
}
