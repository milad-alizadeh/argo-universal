import type { AuthMethod } from '@agentclientprotocol/sdk/unstable';
import type { AgentAuthSubject } from '@repo/contracts';
import { terminalLogin } from '@repo/mocks/agent/terminal-login';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import {
  methodId,
  readTerminal,
  subject,
  terminalStartup,
} from '#mocks/auth-terminal';
import { connectAsDevice, type TestDevice } from '#mocks/engine-channel';
import { codexDeviceCode } from '../acp/connection/vendor-initialization';
import type { AgentLaunch, LaunchLoginTerminal } from '../agent-launch';
import { vendorRegistryIds } from '../vendor';

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

const claudePage = 'https://claude.ai/oauth/authorize?z-sign-in';

const claudePrints = `Opening browser to sign in…\r\nIf the browser didn't open, visit:\r\n\u001b]8;;${claudePage}\u0007\u001b[94m${claudePage}\u001b[39m\u001b]8;;\u0007\r\nPaste code here if prompted > `;

const codexPage = 'https://auth.openai.com/codex/device';

const codexPrints = `1. Open this link in your browser and sign in to your account\r\n   \u001b[94m${codexPage}\u001b[0m\r\n\r\n2. Enter this one-time code\r\n   \u001b[94mABCD-12345\u001b[0m\r\n`;

// What a fake sign-in program did: whether it opened the Server Device's browser, and how it was launched.
type FakeLogin = {
  launch: LaunchLoginTerminal;
  hostBrowser: string[];
  launches: AgentLaunch[];
};

/*
 * A sign-in program that hands its page to the browser `BROWSER` names, or the Server Device's own when none
 * is named, as Claude Code's `auth login` does, then prints what it gives the person and waits for them.
 */
const fakeLogin = (printed: string): FakeLogin => {
  const hostBrowser: string[] = [];
  const launches: AgentLaunch[] = [];

  const launch: LaunchLoginTerminal = async (launched, output) => {
    launches.push(launched);

    if (!launched.env['BROWSER']) hostBrowser.push('opened');

    const exited = Promise.withResolvers<{ exitCode: number }>();

    queueMicrotask(() => output(printed));

    return {
      exited: exited.promise,
      write: () => {},
      resize: () => {},
      close: async () => exited.resolve({ exitCode: 1 }),
    };
  };

  return { launch, hostBrowser, launches };
};

const startSignIn = async (
  login: FakeLogin,
  agent = subject.agent,
  authMethods?: AuthMethod[],
): Promise<Host> => {
  const host = await startAcpEngine(
    {
      ...terminalLogin,
      responses: {},
      steps: [],
      initialize: {
        ...terminalLogin.initialize,
        ...(authMethods && { authMethods }),
      },
      launchLoginTerminal: login.launch,
    },
    undefined,
    agent,
  );

  await host.caller.session.new({ ...emptySessionInput, agent });

  return host;
};

const pairPhone = async (host: Host): Promise<TestDevice> =>
  connectAsDevice(host, { ticket: host.pairing.mint().ticket });

// Starts a sign-in from the phone; the attempt stays pending, as the person has not finished it.
const signInFrom = (
  phone: TestDevice,
  signIn: AgentAuthSubject & { methodId: string },
): void => {
  void phone.caller.agents.authenticate.mutate(signIn).catch(() => {});
};

const printed = async (host: Host, text: string): Promise<void> => {
  await expect
    .poll(async () => (await readTerminal(host)).output, terminalStartup)
    .toContain(text);
};

const codex = { ...subject, agent: vendorRegistryIds.codex };

const codexOwnMethods: AuthMethod[] = [{ id: 'chat-gpt', name: 'ChatGPT' }];

it(
  "a Paired Device's terminal sign-in opens no browser on the Server Device",
  terminalStartup,
  async () => {
    const login = fakeLogin(claudePrints);
    const host = await startSignIn(login);

    signInFrom(await pairPhone(host), { ...subject, methodId });

    await printed(host, 'Paste code');
    expect(login.hostBrowser).toEqual([]);
  },
);

it(
  "a Paired Device's terminal sign-in hands every Device the page the program printed",
  terminalStartup,
  async () => {
    const host = await startSignIn(fakeLogin(claudePrints));

    signInFrom(await pairPhone(host), { ...subject, methodId });

    await expect
      .poll(async () => (await host.caller.agents.authState(subject)).pending)
      .toEqual({ methodId, url: claudePage });
  },
);

it(
  "the Server Device's terminal sign-in still opens the browser there",
  terminalStartup,
  async () => {
    const login = fakeLogin(claudePrints);
    const host = await startSignIn(login);

    void host.caller.agents.authenticate({ ...subject, methodId });

    await printed(host, 'Paste code');
    expect(login.hostBrowser).toEqual(['opened']);
  },
);

it('Codex offers a sign-in with a one-time code beside its own', async () => {
  const host = await startSignIn(
    fakeLogin(codexPrints),
    codex.agent,
    codexOwnMethods,
  );

  expect((await host.caller.agents.authState(codex)).methods).toEqual([
    { id: 'chat-gpt', name: 'ChatGPT', type: 'agent' },
    {
      id: codexDeviceCode,
      name: 'ChatGPT with a code',
      description: 'Sign in on any device with a one-time code',
      type: 'terminal',
    },
  ]);
});

it(
  "Codex's one-time code sign-in runs the Codex CLI's device login",
  terminalStartup,
  async () => {
    const login = fakeLogin(codexPrints);
    const host = await startSignIn(login, codex.agent, codexOwnMethods);

    signInFrom(await pairPhone(host), { ...codex, methodId: codexDeviceCode });

    await expect
      .poll(() => login.launches.at(-1)?.args.slice(-3))
      .toEqual(['cli', 'login', '--device-auth']);
  },
);

it(
  "a Paired Device that picks codex-acp's own ChatGPT sign-in gets the one-time code instead",
  terminalStartup,
  async () => {
    const host = await startSignIn(
      fakeLogin(codexPrints),
      codex.agent,
      codexOwnMethods,
    );

    signInFrom(await pairPhone(host), { ...codex, methodId: 'chat-gpt' });

    await expect
      .poll(async () => (await host.caller.agents.authState(codex)).pending)
      .toEqual({ methodId: codexDeviceCode, url: codexPage });
  },
);
