// The most bytes of an Agent message the voice is sent at once.
const pieceBytes = 500;

const byteLength = (text: string): number => Buffer.byteLength(text, 'utf8');

// The longest start of `text` that fits `limit` bytes without cutting a character.
export function fitting(text: string, limit: number): string {
  let end = 0;

  for (const character of text) {
    if (byteLength(text.slice(0, end + character.length)) > limit) break;
    end += character.length;
  }

  return text.slice(0, end);
}

// Ends a piece at the last space when that leaves most of it, so words stay whole.
function atWord(piece: string, whole: boolean): string {
  const space = piece.lastIndexOf(' ');

  return whole || space < piece.length / 2 ? piece : piece.slice(0, space);
}

// A message in pieces of at most 500 bytes, in order; nothing is dropped and no character is split. The voice is sent `inVoicePieces`, which does drop.
export function inPieces(text: string, limit = pieceBytes): string[] {
  const pieces: string[] = [];
  let rest = text.trim();

  while (rest.length > 0) {
    const piece = atWord(fitting(rest, limit), byteLength(rest) <= limit);
    pieces.push(piece.trim());
    rest = rest.slice(piece.length).trim();
  }

  return pieces;
}

// The most pieces of one Agent message the voice is sent. A longer message floods the voice: with 40 pieces queued it never heard the person (live probe, 2026-12-05).
const voicePieceLimit = 2;

const restOnScreen = 'The rest is in the Feed.';

/*
 * An Agent message as the voice is sent it: the first pieces, with a note that the rest is in the Feed when it is cut.
 * The Feed keeps the whole message; the voice only needs enough to say it.
 */
export function inVoicePieces(text: string): string[] {
  const pieces = inPieces(text);

  if (pieces.length <= voicePieceLimit) return pieces;

  const kept = pieces.slice(0, voicePieceLimit);
  const room = pieceBytes - byteLength(` ${restOnScreen}`);
  const [last = ''] = inPieces(kept.pop() ?? '', room);

  return [...kept, `${last} ${restOnScreen}`];
}

/*
 * An Agent message as the voice is handed it: its start, at most two pieces long, in one hand-over. Each provider
 * splits it as its own link needs. Handed over in pieces, Grok voice summed up each piece in a response of its own.
 */
export const forVoice = (text: string): string => inVoicePieces(text).join(' ');
