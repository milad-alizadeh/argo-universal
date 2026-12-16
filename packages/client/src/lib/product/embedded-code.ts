// A program passed inline to an interpreter, such as `python3 -c '…'`, and where it sits in the command.
export interface EmbeddedCode {
  language: string;
  code: string;
  // The code's first and last index in the command, inside its quotes.
  start: number;
  end: number;
}

// Each interpreter, the language it runs, and the flags that make its next argument a program.
const interpreters = new Map([
  ['python', { language: 'python', flags: ['-c'] }],
  ['python3', { language: 'python', flags: ['-c'] }],
  ['node', { language: 'javascript', flags: ['-e', '--eval'] }],
  ['bash', { language: 'bash', flags: ['-c', '-lc'] }],
  ['sh', { language: 'bash', flags: ['-c', '-lc'] }],
  ['zsh', { language: 'bash', flags: ['-c', '-lc'] }],
]);

/*
 * One quoted argument. A single-quoted program cannot hold a single quote in a shell; a double-quoted one with a
 * backslash may hold an escaped quote, which this does not unpick, so it stays coloured as bash rather than wrong.
 */
const quotedArgument = /'(?<single>[^']*)'|"(?<double>[^"\\]*)"/g;

// The text before its last word, and that word.
function lastWord(text: string): [string, string] {
  const trimmed = text.trimEnd();
  const at = Math.max(trimmed.lastIndexOf(' '), trimmed.lastIndexOf('\t'));

  return [trimmed.slice(0, at + 1), trimmed.slice(at + 1)];
}

// The language a quoted argument is in, when the two words before it are an interpreter and its program flag.
function languageBefore(head: string): string | undefined {
  const [rest, flag] = lastWord(head);
  const [, path] = lastWord(rest);
  const interpreter = interpreters.get(path.slice(path.lastIndexOf('/') + 1));

  return interpreter?.flags.includes(flag) ? interpreter.language : undefined;
}

export function embeddedCode(command: string): EmbeddedCode[] {
  return [...command.matchAll(quotedArgument)].flatMap((match) => {
    const code = match.groups?.single ?? match.groups?.double;
    const head = command.slice(0, match.index);
    // A program is its own argument, so its quote opens a word.
    const opensWord = head === '' || /\s$/.test(head);
    const language = opensWord ? languageBefore(head) : undefined;

    if (code === undefined || language === undefined) return [];

    const start = match.index + 1;

    return [{ language, code, start, end: start + code.length }];
  });
}
