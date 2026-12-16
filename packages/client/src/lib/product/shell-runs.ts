import { type SyntaxRun, syntaxRuns } from '@repo/kit/primitives/content/code';
import { type EmbeddedCode, embeddedCode } from './embedded-code';

const shownOutput = (output: string): string =>
  output.replaceAll('\r\n', '\n').replace(/\n$/, '');

// Bash colours for a stretch of the command; one too long to colour draws plain.
const bashRuns = (text: string): SyntaxRun[] =>
  text === '' ? [] : (syntaxRuns(text, 'bash') ?? [{ text }]);

const embeddedRuns = ({ code, language }: EmbeddedCode): SyntaxRun[] =>
  code === '' ? [] : (syntaxRuns(code, language) ?? [{ text: code }]);

// The command coloured as bash, with any inline program in its own language between its quotes.
export function commandRuns(command: string): SyntaxRun[] {
  const runs: SyntaxRun[] = [];
  let from = 0;

  for (const embedded of embeddedCode(command)) {
    runs.push(...bashRuns(command.slice(from, embedded.start)));
    runs.push(...embeddedRuns(embedded));
    from = embedded.end;
  }

  runs.push(...bashRuns(command.slice(from)));

  return runs;
}

// Output is not bash, so it stays plain under the coloured command.
function outputRuns(output: string): SyntaxRun[] {
  const shown = shownOutput(output);

  return shown ? [{ text: `\n${shown}` }] : [];
}

// A prompt, the command, then whatever it has printed.
export const shellRuns = (command: string, output = ''): SyntaxRun[] => [
  { text: '$ ' },
  ...commandRuns(command),
  ...outputRuns(output),
];
