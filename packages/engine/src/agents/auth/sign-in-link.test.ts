import { expect, it } from 'vitest';
import { signInLink } from './sign-in-link';

const claude =
  "Opening browser to sign in…\r\nIf the browser didn't open, visit:\r\n\u001b]8;;https://claude.ai/oauth/authorize?z-abc\u0007\u001b[94mhttps://claude.ai/oauth/authorize?z-abc\u001b[39m\u001b]8;;\u0007\r\nPaste code here if prompted > ";

const codex =
  '1. Open this link in your browser and sign in to your account\r\n   \u001b[94mhttps://auth.openai.com/codex/device\u001b[0m\r\n\r\n2. Enter this one-time code\r\n';

it("reads the target of the sign-in program's hyperlink", () => {
  expect(signInLink(claude)).toBe('https://claude.ai/oauth/authorize?z-abc');
});

it('reads a plain https link printed between colours', () => {
  expect(signInLink(codex)).toBe('https://auth.openai.com/codex/device');
});

it('waits for a link the output has not finished printing', () => {
  expect(signInLink('visit:\r\n\u001b]8;;https://claude.ai/oauth/auth')).toBe(
    undefined,
  );
  expect(signInLink('visit https://auth.openai.com/codex/dev')).toBe(
    undefined,
  );
});

it('offers no link that is not https', () => {
  expect(signInLink('visit http://localhost:1455/callback\r\n')).toBe(
    undefined,
  );
  expect(
    signInLink('\u001b]8;;file:///etc/passwd\u0007x\u001b]8;;\u0007'),
  ).toBe(undefined);
});
