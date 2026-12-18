import type { SyntaxRun } from '@repo/kit/primitives/content/code';

const shownOutput = (output: string): string =>
  output.replaceAll('\r\n', '\n').replace(/\n$/, '');

function outputRuns(output: string): SyntaxRun[] {
  const shown = shownOutput(output);

  return shown ? [{ text: `\n${shown}` }] : [];
}

// The pieces a command line is read in, tried in turn: a quoted string, a redirection such as `2>&1`, an operator that starts the next command, a run of spaces, or a word.
const pieceForms = [
  /'[^']*'?/y,
  /"(?:\\.|[^"\\])*"?/y,
  /\d*(?:>>|&>|[<>])&?\d*/y,
  /&&|\|\||[|;&]/y,
  /\s+/y,
  /[^\s"&';<>|]+/y,
];

function pieceAt(command: string, at: number): string {
  for (const form of pieceForms) {
    form.lastIndex = at;
    const [piece] = form.exec(command) ?? [];

    if (piece) return piece;
  }

  // Nothing else matches a lone character, such as a stray `<`; it reads as itself.
  return command.charAt(at);
}

function* pieces(command: string): Generator<string> {
  for (let at = 0; at < command.length;) {
    const piece = pieceAt(command, at);

    yield piece;
    at += piece.length;
  }
}

const separators = new Set(['&&', '||', '|', ';', '&']);

// An environment assignment before the command, such as `FOO=1`.
const assignment = /^[A-Za-z_]\w*=/;

function addRun(runs: SyntaxRun[], text: string): void {
  const last = runs.at(-1);

  if (last && last.type === undefined) last.text += text;
  else runs.push({ text });
}

/*
 * The command with only each command's name coloured: the first word at its start and after each `|`, `&&`, `||` or
 * `;`. Flags, strings, paths and operators stay in the foreground, so the one colour marks where each command begins.
 */
export function commandRuns(command: string): SyntaxRun[] {
  const runs: SyntaxRun[] = [];
  let expectsName = true;

  for (const piece of pieces(command)) {
    if (separators.has(piece)) expectsName = true;

    const named = expectsName && !/^\s/.test(piece) && !separators.has(piece);

    if (named && !assignment.test(piece)) {
      runs.push({ text: piece, type: 'function' });
      expectsName = false;
    } else addRun(runs, piece);
  }

  return runs;
}

// A prompt, the command with its names coloured, then whatever it has printed.
export const shellRuns = (command: string, output = ''): SyntaxRun[] => [
  { text: '$ ' },
  ...commandRuns(command),
  ...outputRuns(output),
];
