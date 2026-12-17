import { describe, expect, it } from 'vitest';
import { embeddedCode } from './embedded-code';

describe('embeddedCode', () => {
  it.each([
    ["python3 -c 'print(1)'", 'python', 'print(1)'],
    ['python -c "import sys"', 'python', 'import sys'],
    ["node -e 'console.log(1)'", 'javascript', 'console.log(1)'],
    ['node --eval "process.exit(0)"', 'javascript', 'process.exit(0)'],
    ["bash -c 'ls | wc -l'", 'bash', 'ls | wc -l'],
    ["/bin/zsh -lc 'git status'", 'bash', 'git status'],
  ])('finds the %s program', (command, language, code) => {
    expect(embeddedCode(command)).toEqual([
      expect.objectContaining({ language, code }),
    ]);
  });

  it('reads only the flag that makes the next argument a program', () => {
    expect(embeddedCode("bash -e 'script.sh'")).toEqual([]);
    expect(embeddedCode("node -c 'file.js'")).toEqual([]);
    expect(embeddedCode("python -e 'x'")).toEqual([]);
  });

  it('finds nothing in a plain command', () => {
    expect(embeddedCode('pnpm test -- --reporter=dot')).toEqual([]);
  });

  it('leaves a double-quoted program with escapes alone', () => {
    expect(embeddedCode('python -c "print(\\"hi\\")"')).toEqual([]);
  });
});

it('places each program inside its quotes in the command', () => {
  const command = "cat a.json | python3 -c 'import json' && node -e 'f()'";

  expect(
    embeddedCode(command).map(({ start, end }) => command.slice(start, end)),
  ).toEqual(['import json', 'f()']);
});

it('finds a Python heredoc inside a shell wrapper without consuming later shell lines', () => {
  const command = `/bin/zsh -lc "cd tools; python3 - <<'PY'
import sys
print(sys.version)
PY
tail README.md"`;

  const [program] = embeddedCode(command);
  expect(program?.language).toBe('python');
  expect(command.slice(program?.start, program?.end)).toBe(
    'import sys\nprint(sys.version)',
  );
});
