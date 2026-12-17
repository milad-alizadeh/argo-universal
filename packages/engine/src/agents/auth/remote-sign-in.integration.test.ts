import { terminalLogin } from '@repo/mocks/agent/terminal-login';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import {
  methodId,
  readTerminal,
  subject,
  terminalStartup,
} from '#mocks/auth-terminal';
import { connectAsDevice } from '#mocks/engine-channel';
import type { AgentLaunch, LaunchLoginTerminal } from '../agent-launch';
import { codexDeviceCode } from '../acp/connection/vendor-initialization';
import { vendorRegistryIds } from '../vendor';

const signInLink = 'https://claude.ai/oauth/authorize?z-sign-in';

/*
 * A sign-in program that behaves as Claude Code's `auth login` does: it hands its OAuth URL to the browser
 * `BROWSER` names, or the host's own browser when none is named, then prints a link to finish by pasting a code.
 */
const claudeLikeLogin = (
  hostBrowser: string[],
  printed = `Opening browser to sign in…\r\nIf the browser didn't open, visit:\r\n\u001b]8;;${signInLink}\u0007\u001b[94m${signInLink}\u001b[39m\u001b]8;;\u0007\r\nPaste code here if prompted > `,
): { launch: LaunchLoginTerminal; launches: AgentLaunch[] } => {
  const launches: AgentLaunch[] = [];

  const launch: LaunchLoginTerminal = async (launched, output) => {
    launches.push(launched);

    if (!launched.env['BROWSER']) hostBrowser.push('opened');

    const exited = Promise.withResolvers<{ exitCode: number }>();

    queueMicrotask(() => output(printed));

    return {
      exited: exited.promise,
      write: (text) => {
        if (text.includes('\r')) exited.resolve({ exitCode: 0 });
      },
      resize: () => {},
      close: async () => exited.resolve({ exitCode: 1 }),
    };
  };

  return { launch, launches };
};

const startSignIn = async (
  hostBrowser: string[],
): Promise<Awaited<ReturnType<typeof startAcpEngine>>> => {
  const host = await startAcpEngine({
    ...terminalLogin,
    responses: {},
    steps: [],
    launchLoginTerminal: claudeLikeLogin(hostBrowser).launch,
  });

  await host.caller.session.new(emptySessionInput);

  return host;
};

it(
  'a sign-in a Paired Device starts opens nothing on the Server Device and hands that Device the link',
  terminalStartup,
  async () => {
    const hostBrowser: string[] = [];
    const host = await startSignIn(hostBrowser);
    const { ticket } = host.pairing.mint();
    const phone = await connectAsDevice(host, { ticket });
    const result = phone.caller.agents.authenticate.mutate({
      ...subject,
      methodId,
    });

    await expect
      .poll(async () => (await readTerminal(host)).output)
      .toContain('Paste code');
    expect(hostBrowser).toEqual([]);
    expect(
      (await phone.caller.agents.authState.query(subject)).pending,
    ).toEqual({ methodId, url: signInLink });

    await phone.caller.agents.authTerminalInput.mutate({
      ...subject,
      input: { type: 'write', text: 'pasted-code\r' },
    });
    expect(await result).toEqual({ status: 'ok' });
  },
);

it(
  'a sign-in the Server Device starts still opens the browser there',
  terminalStartup,
  async () => {
    const hostBrowser: string[] = [];
    const host = await startSignIn(hostBrowser);
    const result = host.caller.agents.authenticate({ ...subject, methodId });

    await expect
      .poll(async () => (await host.caller.agents.authState(subject)).pending)
      .toEqual({ methodId, url: signInLink });
    expect(hostBrowser).toEqual(['opened']);

    await host.caller.agents.authTerminalInput({
      ...subject,
      input: { type: 'write', text: '\r' },
    });
    expect(await result).toEqual({ status: 'ok' });
  },
);

const codexDevicePage = 'https://auth.openai.com/codex/device';

it(
  'Codex offers a sign-in with a one-time code, which a Paired Device finishes on its own browser',
  terminalStartup,
  async () => {
    const program = claudeLikeLogin(
      [],
      `1. Open this link in your browser and sign in to your account\r\n   \u001b[94m${codexDevicePage}\u001b[0m\r\n\r\n2. Enter this one-time code\r\n   \u001b[94mABCD-12345\u001b[0m\r\n`,
    );
    const codex = { ...subject, agent: vendorRegistryIds.codex };
    const host = await startAcpEngine(
      {
        ...terminalLogin,
        responses: {},
        steps: [],
        initialize: {
          ...terminalLogin.initialize,
          authMethods: [{ id: 'chat-gpt', name: 'ChatGPT' }],
        },
        launchLoginTerminal: program.launch,
      },
      undefined,
      codex.agent,
    );

    await host.caller.session.new({ ...emptySessionInput, agent: codex.agent });

    const { methods } = await host.caller.agents.authState(codex);

    expect(methods).toContainEqual({
      id: codexDeviceCode,
      name: 'ChatGPT with a code',
      description: expect.any(String),
      type: 'terminal',
    });

    const { ticket } = host.pairing.mint();
    const phone = await connectAsDevice(host, { ticket });
    const result = phone.caller.agents.authenticate.mutate({
      ...codex,
      methodId: codexDeviceCode,
    });

    await expect
      .poll(async () => (await phone.caller.agents.authState.query(codex)).pending)
      .toEqual({ methodId: codexDeviceCode, url: codexDevicePage });
    expect(program.launches.at(-1)?.args.slice(-3)).toEqual([
      'cli',
      'login',
      '--device-auth',
    ]);

    await phone.caller.agents.authTerminalInput.mutate({
      ...codex,
      input: { type: 'write', text: '\r' },
    });
    expect(await result).toEqual({ status: 'ok' });
  },
);
