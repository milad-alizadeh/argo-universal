import type {
  PromptRequest,
  PromptResponse,
  ResumeSessionRequest,
} from '@agentclientprotocol/sdk/unstable';
import type { SessionPromptInput } from '@repo/contracts';
import type { ScriptedScenario } from '@repo/mocks/agent/scripted-scenario';
import { expect, it, vi } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { sessionProcessesOf } from '#mocks/scripted-agent';
import { withoutSessionAccess } from '#mocks/session-access';

const prompt = (text: string): SessionPromptInput['prompt'] => [
  { type: 'text', text },
];

type Host = Awaited<ReturnType<typeof startAcpEngine>>;

type Requests = { prompts: PromptRequest[]; resumes: ResumeSessionRequest[] };

const answered = (requests: Requests): ScriptedScenario => ({
  steps: [],
  responses: {
    'session/resume': [{ requests: requests.resumes }],
    'session/prompt': [
      { result: { stopReason: 'end_turn' }, requests: requests.prompts },
      { result: { stopReason: 'end_turn' }, requests: requests.prompts },
    ],
  },
});

const send = async (host: Host, text: string): Promise<void> => {
  await host.caller.session.prompt({
    sessionId: 'session-1',
    prompt: prompt(text),
  });
};

// The Agent's account is replaced, as Sign in with another account does; reading the new one may fail here.
const switchAccount = (host: Host): void => {
  void host.engine
    .getSnapshot()
    .context.acpResources.accounts.switched('mock')
    .catch(() => {});
};

// The Agent processes Sessions run on; an account read starts its own, with no Project.
const sessions = (host: Host): Host['agent']['processes'] =>
  sessionProcessesOf(host.agent.processes);

const lastProcess = (host: Host): Host['agent']['processes'][number] => {
  const process = sessions(host).at(-1);

  if (!process) throw new Error('No Agent process started');

  return process;
};

it.each([
  ['its own', undefined],
  ['a shared', withoutSessionAccess],
] as const)(
  'a Session idle at an account switch leaves %s Agent process, then loads its next Turn on a new one',
  async (_kind, sessionAccess) => {
    const requests: Requests = { prompts: [], resumes: [] };
    const host = await startAcpEngine({ ...answered(requests), sessionAccess });
    await send(host, 'Before');
    await waitForAcpSessionIdle(host, 'session-1');
    const previous = lastProcess(host);
    const started = sessions(host).length;

    switchAccount(host);

    await vi.waitFor(() => expect(previous.terminations).toBe(1));
    await send(host, 'After');
    await vi.waitFor(() => expect(requests.prompts).toHaveLength(2));
    expect(sessions(host)).toHaveLength(started + 1);
    expect(requests.resumes.at(-1)).toMatchObject({
      sessionId: requests.prompts[0]?.sessionId,
    });
  },
);

it.each([
  ['its own', undefined],
  ['a shared', withoutSessionAccess],
] as const)(
  'a Turn running at an account switch finishes on %s Agent process, then its Session moves',
  async (_kind, sessionAccess) => {
    const requests: Requests = { prompts: [], resumes: [] };
    const running = Promise.withResolvers<PromptResponse>();
    const scenario = answered(requests);

    const host = await startAcpEngine({
      ...scenario,
      responses: {
        ...scenario.responses,
        'session/prompt': [
          { result: running.promise, requests: requests.prompts },
          { result: { stopReason: 'end_turn' }, requests: requests.prompts },
        ],
      },
      sessionAccess,
    });

    await send(host, 'Running');
    await vi.waitFor(() => expect(requests.prompts).toHaveLength(1));
    const previous = lastProcess(host);
    const started = sessions(host).length;

    switchAccount(host);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(previous.terminations).toBe(0);

    running.resolve({ stopReason: 'end_turn' });
    await vi.waitFor(() => expect(previous.terminations).toBe(1));
    await send(host, 'After');
    await vi.waitFor(() => expect(requests.prompts).toHaveLength(2));
    expect(sessions(host)).toHaveLength(started + 1);
  },
);
