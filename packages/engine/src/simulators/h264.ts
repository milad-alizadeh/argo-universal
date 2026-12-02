const nalSps = 7;

const nalIdr = 5;

// A NAL header's type is its low five bits.
const nalTypes = 32;

// The parameter sets and the first slice sit within the first bytes of an access unit.
const searchBytes = 256;

const startCodeLength = 3;

// H264 Annex-B: a keyframe carries an SPS or an IDR slice after a start code.
export function isKeyframe(data: Uint8Array): boolean {
  const last = Math.min(data.length - startCodeLength - 1, searchBytes);

  for (let at = 0; at <= last; at += 1) {
    const startCode =
      data[at] === 0 && data[at + 1] === 0 && data[at + 2] === 1;

    const nal = (data[at + startCodeLength] ?? 0) % nalTypes;

    if (startCode && (nal === nalSps || nal === nalIdr)) return true;
  }

  return false;
}
