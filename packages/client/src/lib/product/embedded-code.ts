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

function inlinePrograms(command: string): EmbeddedCode[] {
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

// A shell wrapper's title can be the exact script inside its outer quotes.
export function shellScript(command: string): string | undefined {
  return /^(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(
    command,
  )?.[2];
}

const heredoc =
  /\b(python3?|node)[ \t]+(?:-[ \t]*)?<<[ \t]*(['"]?)(\w+)\2[ \t\r]*\n(.*?)\r?\n\3$/gms;

function programs(script: string): EmbeddedCode[] {
  const found: EmbeddedCode[] = [];
  let from = 0;

  for (const match of script.matchAll(heredoc)) {
    const code = match[4] ?? '';
    const start = match.index + match[0].indexOf('\n') + 1;
    const language = match[1] === 'node' ? 'javascript' : 'python';
    found.push(...offsetPrograms(script.slice(from, match.index), from), {
      language,
      code,
      start,
      end: start + code.length,
    });
    from = match.index + match[0].length;
  }

  return [...found, ...offsetPrograms(script.slice(from), from)];
}

function offsetPrograms(text: string, offset: number): EmbeddedCode[] {
  return inlinePrograms(text).map((item) => ({
    ...item,
    start: item.start + offset,
    end: item.end + offset,
  }));
}

export function embeddedCode(command: string): EmbeddedCode[] {
  const script = shellScript(command);

  if (script === undefined) return programs(command);
  const offset = command.length - script.length - 1;
  const nested = programs(script);

  if (!nested.length)
    return [
      {
        language: 'bash',
        code: script,
        start: offset,
        end: offset + script.length,
      },
    ];

  return nested.map((item) => ({
    ...item,
    start: item.start + offset,
    end: item.end + offset,
  }));
}
