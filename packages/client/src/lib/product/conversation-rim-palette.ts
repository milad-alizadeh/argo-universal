import type { Palette, RGB } from 'distortion-waves';

const black: RGB = [0, 0, 0];

// How far toward black the palette's deeper shades go.
const deeper = 0.15;

const deepest = 0.3;

const mix = (from: RGB, to: RGB, share: number): RGB => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
];

// Only the colour and deeper shades of it: a lighter one turns a red rim pink.
function deepPalette(colour: RGB): Palette {
  return {
    colors: [
      colour,
      mix(colour, black, deeper),
      colour,
      mix(colour, black, deepest),
    ],
    ahead: colour,
    behind: mix(colour, black, deepest),
  };
}

/*
 * The rim's colours while the microphone is muted, by how far it has turned: 0 is the live palette itself, 1 is the
 * theme's deep danger red alone.
 */
export function mutedRimPalette(
  live: Palette,
  danger: RGB,
  share: number,
): Palette {
  if (share <= 0) return live;

  const muted = deepPalette(danger);

  const shade = (index: number): RGB =>
    muted.colors[index % muted.colors.length] ?? danger;

  return {
    colors: live.colors.map((colour, index) =>
      mix(colour, shade(index), share),
    ),
    ahead: mix(live.ahead, muted.ahead, share),
    behind: mix(live.behind, muted.behind, share),
  };
}
