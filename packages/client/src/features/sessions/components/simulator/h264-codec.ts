const nalSps = 7;

const nalTypeMask = 0x1f;

const hexRadix = 16;

const byteWidth = 2;

// An SPS carries profile, constraint flags and level in the three bytes after its NAL header.
const profileBytes = 3;

const startCodeLength = 3;

const hex = (byte: number): string =>
  byte.toString(hexRadix).padStart(byteWidth, '0');

// The WebCodecs codec string ("avc1.640028") for an Annex-B access unit that carries an SPS, or undefined without one.
export function avcCodecOf(data: Uint8Array): string | undefined {
  for (let at = 0; at + startCodeLength + profileBytes < data.length; at += 1) {
    const startCode =
      data[at] === 0 && data[at + 1] === 0 && data[at + 2] === 1;

    if (startCode && ((data[at + startCodeLength] ?? 0) & nalTypeMask) === nalSps) {
      const first = at + startCodeLength + 1;
      const [profile = 0, constraints = 0, level = 0] = data.subarray(
        first,
        first + profileBytes,
      );

      return `avc1.${hex(profile)}${hex(constraints)}${hex(level)}`;
    }
  }

  return undefined;
}
