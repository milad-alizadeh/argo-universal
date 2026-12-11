const nalSps = 7;

// A NAL header's type is its low five bits.
const nalTypes = 32;

const hexRadix = 16;

const byteWidth = 2;

// An SPS carries profile, constraint flags and level in the three bytes after its NAL header.
const profileBytes = 3;

const startCodeLength = 3;

// The bytes 0, 0, 1 that open a NAL unit, joined as `join()` writes them.
const startCode = '0,0,1';

const hex = (byte: number): string =>
  byte.toString(hexRadix).padStart(byteWidth, '0');

// Where an SPS NAL unit's header sits: after a three-byte start code, with type 7.
const isSpsHeader = (data: Uint8Array, at: number): boolean =>
  [data[at], data[at + 1], data[at + 2]].join() === startCode &&
  (data[at + startCodeLength] ?? 0) % nalTypes === nalSps;

// The WebCodecs codec string ("avc1.640028") for an Annex-B access unit that carries an SPS, or undefined without one.
export function avcCodecOf(data: Uint8Array): string | undefined {
  const at = data.findIndex((_, index) => isSpsHeader(data, index));

  if (at < 0) return undefined;

  const first = at + startCodeLength + 1;

  const [profile = 0, constraints = 0, level = 0] = data.subarray(
    first,
    first + profileBytes,
  );

  return `avc1.${hex(profile)}${hex(constraints)}${hex(level)}`;
}
