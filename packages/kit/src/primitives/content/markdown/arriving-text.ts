import { motionDuration } from '#kit/motion';

/*
 * What a block that is still being written remembers of its text between renders: the text it drew
 * last, and where each run of newly arrived text begins, oldest first. A run fades in; text before
 * the first mark has settled.
 */
export interface Trail {
  text: string;
  marks: readonly number[];
}

// How long a run of arrived text takes to fade in: the VoiceGlow's attack, so text arrives as the glow rises.
export const fadeMilliseconds = motionDuration.glow;

/*
 * The most runs kept. A block draws at most once a frame, and at 120 frames a second this many
 * draws outlast a fade, so a run older than that has faded and joins the settled text.
 */
export const maxRuns = 40;

/*
 * The most runs iOS and Android fade at once. Each is a copy of the block laid over it, so they are
 * few: chunks come no closer than the Server's 60 ms batch, and the fade shows most of a run early, so by
 * the time a fifth run begins the first is all but opaque and joins the settled text.
 */
export const maxCopies = 4;

// The runs still fading where each is a copy of its block.
export const copiedMarks = (marks: readonly number[]): readonly number[] =>
  marks.slice(-maxCopies);

export const settledTrail = (text: string): Trail => ({ text, marks: [] });

// A block that starts while its message streams is new from its first letter.
export const arrivingTrail = (text: string): Trail => ({ text, marks: [0] });

// Where a block stands as it is first drawn.
export interface Start {
  // Whether its Markdown was already on screen and streaming.
  began: boolean;
  // Whether the block is the one being written.
  growing: boolean;
}

/*
 * The trail a block starts with. One that starts in a Markdown already streaming is new, whether it
 * is still being written or the chunk that brought it also finished it. One drawn with its Markdown
 * was there to read: it fades nothing, and is followed only while it is written.
 */
export function firstTrail(
  readText: () => string,
  { began, growing }: Start,
): Trail | null {
  if (began) return arrivingTrail(readText());

  return growing ? settledTrail(readText()) : null;
}

// Keep a word and its ligatures or joined glyphs in the run that already draws it.
function newRunStart(previous: string, text: string): number | undefined {
  const added = text.slice(previous.length);
  const wordBoundary = /\s$/.test(previous) ? /(?:^|\s)\S/ : /\s\S/;
  const boundary = added.search(wordBoundary);

  return boundary < 0 ? undefined : previous.length + boundary;
}

function grownMarks(trail: Trail, text: string): readonly number[] {
  const start = newRunStart(trail.text, text);

  return start === undefined
    ? trail.marks
    : [...trail.marks, start].slice(-maxRuns);
}

/*
 * Text that grew begins a run where the old text ended. Text that changed any other way, as when
 * `**bo` becomes bold, moved what is on screen, so nothing fades: a letter already read never fades twice.
 */
function grownTrail(trail: Trail, text: string): Trail {
  if (text === trail.text) return trail;

  if (!text.startsWith(trail.text)) return settledTrail(text);

  return { text, marks: grownMarks(trail, text) };
}

const followed = (trail: Trail | null, text: string): Trail =>
  trail ? grownTrail(trail, text) : settledTrail(text);

// A block that stopped growing fades the last text it was given, then has nothing left to follow.
function lastTrail(trail: Trail, text: string): Trail | null {
  const last = grownTrail(trail, text);

  return last.marks.length ? last : null;
}

/*
 * The trail after a render. A growing block follows its text from the first render it grows in,
 * fading nothing it already showed. A block that has stopped growing keeps its runs until they have
 * faded, then remembers nothing: `null` costs a settled block no work.
 */
export function followText(
  trail: Trail | null,
  text: string,
  growing: boolean,
): Trail | null {
  if (growing) return followed(trail, text);

  return trail && lastTrail(trail, text);
}

// One run of a block's text, and where it starts in the block.
export interface Run {
  text: string;
  start: number;
}

// A piece of a run, drawn whole: settled text, or text that arrived together and fades in together.
export interface Piece extends Run {
  arriving: boolean;
  // Where the run it arrived in begins; none for settled text.
  run: number | undefined;
}

const cutsWithin = ({ text, start }: Run, marks: readonly number[]): number[] =>
  marks.filter((mark) => mark > start && mark < start + text.length);

function pieceAt(start: number, marks: readonly number[]): Omit<Piece, 'text'> {
  const run = marks.findLast((mark) => mark <= start);

  return { start, arriving: run !== undefined, run };
}

// A run cut at each mark inside it. A piece at or past the first mark arrived, and fades.
export function piecesOf(run: Run, marks: readonly number[]): Piece[] {
  const end = run.start + run.text.length;
  const edges = [run.start, ...cutsWithin(run, marks), end];

  return edges.slice(0, -1).map((start, index) => ({
    text: run.text.slice(
      start - run.start,
      (edges[index + 1] ?? end) - run.start,
    ),
    ...pieceAt(start, marks),
  }));
}
