import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Json } from '../eventkit';

// What the fake answers one verb with: its JSON and exit code, as argo-eventkit writes them.
export type FakeAnswer = { stdout: string; exit?: number };

export type FakeCall = { verb: string; input: unknown };

export type FakeEventKit = {
  // The folder to put first on the test Server's PATH.
  folder: string;
  answer: (verb: string, answer: FakeAnswer) => void;
  calls: () => FakeCall[];
};

/*
 * argo-eventkit as a script on PATH, the boundary the Plugin kit lets a test replace (ADR-0025). It records each
 * verb and its stdin, and answers `{"ok":true,"result":{"verb":…,"input":…}}` unless a test set an answer.
 */
const script = `#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const verb = process.argv[2];
const input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}');
fs.appendFileSync(path.join(__dirname, 'calls.jsonl'), JSON.stringify({ verb, input }) + '\\n');
const answers = JSON.parse(fs.readFileSync(path.join(__dirname, 'answers.json'), 'utf8'));
const answer = answers[verb] ?? { stdout: JSON.stringify({ ok: true, result: { verb, input } }) };
process.stdout.write(answer.stdout);
process.exitCode = answer.exit ?? 0;
`;

export function fakeEventKit(): FakeEventKit {
  const folder = mkdtempSync(path.join(tmpdir(), 'argo-eventkit-'));
  const answers: Record<string, FakeAnswer> = {};
  const file = (name: string): string => path.join(folder, name);

  writeFileSync(file('argo-eventkit'), script);
  chmodSync(file('argo-eventkit'), 0o755);
  writeFileSync(file('answers.json'), '{}');
  writeFileSync(file('calls.jsonl'), '');

  return {
    folder,
    answer: (verb, answer) => {
      answers[verb] = answer;
      writeFileSync(file('answers.json'), JSON.stringify(answers));
    },
    calls: () =>
      readFileSync(file('calls.jsonl'), 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line): FakeCall => {
          const call: unknown = JSON.parse(line);

          if (
            typeof call !== 'object' ||
            call === null ||
            !('verb' in call) ||
            typeof call.verb !== 'string'
          )
            throw new Error(`The fake recorded ${line}`);

          return {
            verb: call.verb,
            input: 'input' in call ? call.input : undefined,
          };
        }),
  };
}

export const ok = (result: Json): FakeAnswer => ({
  stdout: JSON.stringify({ ok: true, result }),
});

export const refused = (
  code: string,
  message: string,
  exit: number,
): FakeAnswer => ({
  stdout: JSON.stringify({ ok: false, error: { code, message } }),
  exit,
});
