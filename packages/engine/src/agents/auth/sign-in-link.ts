import { stripVTControlCharacters } from 'node:util';

const escape = '\u001b';

const bell = '\u0007';

// An OSC 8 hyperlink opens with this, then its parameters, a semicolon and its target.
const hyperlinkStart = `${escape}]8;`;

// A plain link counts once whitespace ends it, so a link still being printed is not offered half written.
const printedLink = /https:\/\/\S+(?=\s)/u;

const isHttps = (candidate: string): boolean => {
  try {
    return new URL(candidate).protocol === 'https:';
  } catch {
    return false;
  }
};

// The text up to a hyperlink's terminator, BEL or ST; none while it is still being printed.
const terminated = (text: string): string | undefined => {
  const end = [bell, `${escape}\\`].flatMap((terminator) => {
    const index = text.indexOf(terminator);

    return index >= 0 ? [index] : [];
  });

  return end.length ? text.slice(0, Math.min(...end)) : undefined;
};

// Each OSC 8 hyperlink's target, as Claude Code prints its sign-in page; a closing hyperlink has an empty one.
const hyperlinkTargets = (output: string): string[] =>
  output
    .split(hyperlinkStart)
    .slice(1)
    .flatMap((rest) => {
      const sequence = terminated(rest);
      const target = sequence?.slice(sequence.indexOf(';') + 1);

      return target ? [target] : [];
    });

/*
 * The page a sign-in program asks the person to open, read from its terminal output: its first https hyperlink,
 * else the first https link it printed. The Device that started the sign-in opens it, rather than the
 * Server Device's browser, which the person may be nowhere near.
 */
export function signInLink(output: string): string | undefined {
  const linked = hyperlinkTargets(output).find(isHttps);

  if (linked) return linked;

  const printed = printedLink.exec(stripVTControlCharacters(output))?.[0];

  return printed && isHttps(printed) ? printed : undefined;
}
