import { millisecondsPerSecond } from '@repo/kit/format-elapsed';
import { fragment, vertex } from './conversation-rim-detail-shaders.web';
import {
  fields,
  instanceCount,
  maxCatchUp,
  secondsPerStep,
  Specks,
  speckField,
} from './conversation-rim-specks.web';

const framesPerSecond = 60;

const backingScale = 0.8;

const ripplePhaseSpeed = 2.6;

const quadVertexCount = 4;

const channelMax = 255;

interface Geometry {
  width: number;
  height: number;
}

interface Details {
  resize: (width: number, height: number) => void;
  draw: (now: number, speech: number) => void;
  // Turns the edge ripples toward one colour, 0 to 255 a channel, by a share from 0 to 1.
  tint: (colour: readonly number[], share: number) => void;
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

  if (vs && fs && program) link(gl, program, [vs, fs]);

  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (program && gl.getProgramParameter(program, gl.LINK_STATUS))
    return program;

  gl.deleteProgram(program);

  return null;
}

function link(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  [vertexShader, fragmentShader]: [WebGLShader, WebGLShader],
): void {
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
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
      tint: this.gl.getUniformLocation(this.program, 'tint'),
      tintShare: this.gl.getUniformLocation(this.program, 'tintShare'),
    };
    this.bind();
  }

  private bind(): void {
    const { gl } = this;

    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quad);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    this.bindInstances();
    gl.uniform1f(this.uniforms.step, secondsPerStep);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  private bindInstances(): void {
    const { gl } = this;
    const floatBytes = Float32Array.BYTES_PER_ELEMENT;

    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.life.data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(
      0,
      speckField.lifetime,
      gl.FLOAT,
      false,
      fields * floatBytes,
      0,
    );
    gl.vertexAttribDivisor(0, 1);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(
      1,
      2,
      gl.FLOAT,
      false,
      fields * floatBytes,
      speckField.lifetime * floatBytes,
    );
    gl.vertexAttribDivisor(1, 1);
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

  public tint(colour: readonly number[], share: number): void {
    const { gl, uniforms } = this;

    if (gl.isContextLost()) return;

    const [red = 0, green = 0, blue = 0] = colour;

    gl.uniform3f(
      uniforms.tint,
      red / channelMax,
      green / channelMax,
      blue / channelMax,
    );
    gl.uniform1f(uniforms.tintShare, share);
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
      Math.min(delta / millisecondsPerSecond, maxCatchUp) *
      speech *
      ripplePhaseSpeed;

    if (moving || this.repainted || this.dirty) this.paint(speech, updated);

    this.repainted = moving;
    this.dirty = false;
  }

  private paint(speech: number, updated: boolean): void {
    const { gl, life, uniforms } = this;

    if (updated) gl.bufferSubData(gl.ARRAY_BUFFER, 0, life.data);

    gl.uniform1f(uniforms.elapsed, life.elapsed);
    gl.uniform1f(uniforms.fraction, life.fraction);
    gl.uniform1f(uniforms.speech, speech);
    gl.uniform1f(uniforms.phase, this.phase);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArraysInstanced(
      gl.TRIANGLE_STRIP,
      0,
      quadVertexCount,
      instanceCount,
    );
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
