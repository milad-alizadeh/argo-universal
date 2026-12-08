import { dustLimit, rippleCount } from './conversation-rim-specks.web';

export const vertex = `#version 300 es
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
uniform vec3 tint;
uniform float tintShare;
out vec2 local;
out vec4 shade;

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
      shade = vec4(0.0);
      return;
    }

    float drift = mix(sin(from * 5.0 + speck.y * 31.0),
                      sin(to * 5.0 + speck.y * 31.0), fraction) * 2.4;
    centre = vec2(speck.y * size.x + drift, size.y - 7.0 - age * speck.z);
    extent = vec2(speck.w + 0.55);
    shade = vec4(mix(vec3(1.0), tint, tintShare), lifetime.y * pow(1.0 - age, 1.35));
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
    shade = vec4(mix(edgeColour(order), tint, tintShare), 0.09 + 0.05 * speech);
  }

  local = corner;
  vec2 pixel = centre + corner * extent;
  gl_Position = vec4(pixel.x / size.x * 2.0 - 1.0, 1.0 - pixel.y / size.y * 2.0, 0.0, 1.0);
}
`;

export const fragment = `#version 300 es
precision mediump float;
in vec2 local;
in vec4 shade;
out vec4 outColour;

void main() {
  float radius = length(local);
  float alpha = shade.a * (1.0 - smoothstep(0.18, 1.0, radius));
  outColour = vec4(shade.rgb * alpha, alpha);
}
`;
