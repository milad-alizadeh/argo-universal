interface Ripple {
  centre: number;
  width: number;
  response: number;
}

const topPosition = 0.25;

const topWidth = 0.19;

const sideWidth = 0.28;

const bottomOuterPosition = 0.16;

const bottomOuterWidth = 0.15;

const bottomCentrePosition = 0.5;

const bottomCentreWidth = 0.16;

const bottomTrailingPosition = 0.84;

export const rippleFields = 3;

const ripple = {
  phaseOffset: 2.4,
  travel: 1.15,
  widthChange: 0.36,
  baseStrength: 0.9,
  speechStrength: 0.65,
  waveStrength: 0.42,
};

// The shader walks clockwise from the top centre, with three ripples along the bottom.
export function rimLayoutOf(width: number, height: number): Ripple[] {
  const bottomStart = width / 2 + height;
  const leftStart = bottomStart + width;

  return [
    { centre: width * topPosition, width: width * topWidth, response: 0.76 },
    {
      centre: width / 2 + height / 2,
      width: height * sideWidth,
      response: 0.57,
    },
    {
      centre: bottomStart + width * bottomOuterPosition,
      width: width * bottomOuterWidth,
      response: 1,
    },
    {
      centre: bottomStart + width * bottomCentrePosition,
      width: width * bottomCentreWidth,
      response: 1,
    },
    {
      centre: bottomStart + width * bottomTrailingPosition,
      width: width * bottomOuterWidth,
      response: 1,
    },
    {
      centre: leftStart + height / 2,
      width: height * sideWidth,
      response: 0.57,
    },
    {
      centre: 2 * (width + height) - width * topPosition,
      width: width * topWidth,
      response: 0.76,
    },
  ];
}

export function writeRipples(
  into: Float32Array,
  rim: Float32Array,
  {
    layout,
    rimTime,
    span,
    strength,
  }: {
    layout: Ripple[];
    rimTime: number;
    span: number;
    strength: number;
  },
): void {
  for (const [index, part] of layout.entries()) {
    const offset = index * rippleFields;
    const phase = rimTime - (part.centre / span) * Math.PI * 2;
    const swell = Math.sin(phase + index * ripple.phaseOffset);
    const response = strength * part.response;

    into[offset] = part.centre + swell * part.width * ripple.travel * response;
    into[offset + 1] = Math.max(
      1,
      part.width * (1 + swell * ripple.widthChange * response),
    );
    into[offset + 2] =
      ripple.baseStrength +
      response *
        (ripple.speechStrength + ripple.waveStrength * (rim[offset + 2] ?? 0));
  }
}
