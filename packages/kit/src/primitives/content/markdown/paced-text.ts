/*
 * How far the reveal may trail a steady stream. Each tick releases the backlog's share of this, so a burst drains
 * fastest while it is largest and the reveal never queues behind the stream (ChatGPT paces its stream the same way).
 */
export const drainMilliseconds = 500;

// The slowest the reveal releases text, so the last words of a backlog do not crawl in.
export const floorCharactersPerSecond = 150;

const millisecondsPerSecond = 1000;

// A tick held back by a busy or hidden page releases no more than this much time's worth.
const longestTick = 1000;

// How much of the streamed text shows, and the part of a character the last tick released but could not show.
export interface Pace {
  shown: number;
  carry: number;
}

// Just after the last space in `text` before `to`, or `from` when there is none.
function lastSpaceCut(text: string, from: number, to: number): number {
  const space = text.slice(from, to).search(/\s\S*$/);

  return space < 0 ? from : from + space + 1;
}

// Characters that open Markdown inside a word, as `**bo` or `[li` do.
const inlineSyntax = /[*_`~[\]<>|\\]/;

/*
 * How far the text may show. While the stream is open its last word may still be growing; one inside a line that
 * holds Markdown syntax waits for the space after it, since its half would show the syntax as plain text. A line's
 * first word, as a fence or a list marker, is the streaming lexer's to hold (streaming-text.ts).
 */
function showableEnd(text: string, from: number, open: boolean): number {
  if (!open) return text.length;

  const cut = lastSpaceCut(text, from, text.length);
  const startsLine = cut === 0 || text[cut - 1] === '\n';

  return !startsLine && inlineSyntax.test(text.slice(cut)) ? cut : text.length;
}

/*
 * Back to just after the last space this tick reaches, or on to the end of the word it stops in, so a word always
 * shows whole: half a word could open emphasis or a link the streaming lexer cannot yet close.
 */
function wordCut(
  text: string,
  { from, to }: { from: number; to: number },
  open: boolean,
): number {
  const end = showableEnd(text, from, open);

  if (to >= end) return end;

  const cut = lastSpaceCut(text, from, to);

  if (cut > from) return cut;

  const next = text.slice(to).search(/\s/);

  return next < 0 ? end : to + next + 1;
}

// How long has passed since the last release, and whether more of the text may follow.
export interface Tick {
  elapsed: number;
  open?: boolean;
}

// The pace after a tick of `text` streaming in.
export function paced(
  text: string,
  pace: Pace,
  { elapsed, open = false }: Tick,
): Pace {
  const backlog = text.length - pace.shown;

  if (backlog <= 0) return { shown: text.length, carry: 0 };

  const perMillisecond = Math.max(
    floorCharactersPerSecond / millisecondsPerSecond,
    backlog / drainMilliseconds,
  );

  const exact = pace.carry + Math.min(elapsed, longestTick) * perMillisecond;
  const released = Math.min(backlog, Math.floor(exact));
  const to = pace.shown + released;
  const shown = released ? wordCut(text, { from: pace.shown, to }, open) : to;

  return { shown, carry: shown === to ? exact - released : 0 };
}
