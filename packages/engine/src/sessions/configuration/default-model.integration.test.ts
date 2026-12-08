import type {
  PromptRequest,
  SessionConfigOption,
  SetSessionConfigOptionRequest,
} from '@agentclientprotocol/sdk/unstable';
import { agentOptions } from '@repo/db/schema';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import {
  collectOptions,
  optionsInput,
  optionsScenario,
  optionsSessionId,
} from './agent-options.test.mocks';

const opus = { value: 'opus', name: 'Opus 5.5' };

const haiku = { value: 'haiku', name: 'Haiku 4.5' };

const defaultModel = {
  value: 'default',
  name: 'Default',
  description: opus.name,
};

const model = {
  id: 'model',
  type: 'select',
  category: 'model',
  name: 'Model',
  currentValue: 'default',
  options: [defaultModel, opus, haiku],
} satisfies SessionConfigOption;

it('discovers and saves the concrete default model', async () => {
  const host = await startAcpEngine(
    optionsScenario([], {
      result: { sessionId: optionsSessionId, configOptions: [model] },
    }),
  );

  const options = await collectOptions(
    host.caller.session.agentOptions(optionsInput()),
  );

  expect(options).toMatchObject([
    { configId: 'model', currentValue: 'opus', options: [opus, haiku] },
  ]);

  const stream = (
    await host.caller.session.agentOptions({
      ...optionsInput(),
      picks: { model: 'default' },
    })
  )[Symbol.asyncIterator]();

  try {
    expect((await stream.next()).value?.configOptions).toEqual(options);
  } finally {
    await stream.return?.();
  }
});

it('folds a pre-upgrade cached model list before discovery can refresh it', async () => {
  const host = await startAcpEngine(optionsScenario([]));

  const input = optionsInput();

  const { id: configId, ...storedModel } = model;

  host.database
    .insert(agentOptions)
    .values({
      ...input,
      configOptions: [{ ...storedModel, configId }],
      revision: 1,
    })
    .run();
  await host.caller.agent.setSuggestionModel({
    id: input.agent,
    choice: { type: 'model', value: 'default' },
  });

  expect(await host.caller.agent.getSuggestionModels()).toContainEqual(
    expect.objectContaining({
      id: input.agent,
      choice: { type: 'model', value: 'opus' },
      models: [opus, haiku],
    }),
  );

  const stream = (await host.caller.session.agentOptions(input))[
    Symbol.asyncIterator
  ]();

  try {
    expect((await stream.next()).value?.configOptions).toMatchObject([
      { configId: 'model', currentValue: 'opus', options: [opus, haiku] },
    ]);
  } finally {
    await stream.return?.();
  }
});

it('reopens a Session with its previously saved default by sending the concrete model', async () => {
  const requests: SetSessionConfigOptionRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    configOptions: [
      {
        ...model,
        options: [
          { ...defaultModel, description: 'Agent default' },
          opus,
          haiku,
        ],
      },
    ],
    responses: {
      'session/resume': [
        { result: { configOptions: [{ ...model, currentValue: 'haiku' }] } },
      ],
      'session/set_config_option': [
        {
          requests,
          result: { configOptions: [{ ...model, currentValue: 'opus' }] },
        },
      ],
    },
  });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);
  expect((await host.caller.session.get(created)).configOptions).toMatchObject([
    { configId: 'model', currentValue: 'default' },
  ]);
  await closeTestSession(host, created);

  await host.caller.session.open(created);

  expect(requests).toMatchObject([{ configId: 'model', value: 'opus' }]);
  expect((await host.caller.session.get(created)).configOptions).toMatchObject([
    { configId: 'model', currentValue: 'opus', options: [opus, haiku] },
  ]);
});

it('shows a held default as the concrete model and sends it before the next Turn', async () => {
  const prompted = Promise.withResolvers<PromptRequest>();

  const finish = Promise.withResolvers<void>();

  const requests: SetSessionConfigOptionRequest[] = [];

  const host = await startAcpEngine({
    steps: [],
    configOptions: [{ ...model, currentValue: 'haiku' }],
    responses: {
      'session/prompt': [{ received: prompted, waitFor: finish.promise }],
      'session/set_config_option': [
        { requests, result: { configOptions: [model] } },
      ],
    },
  });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  try {
    await prompted.promise;

    const held = await host.caller.session.setConfigOption({
      ...created,
      configId: 'model',
      type: 'id',
      value: 'default',
    });

    expect(held.configOptions).toMatchObject([
      { configId: 'model', currentValue: 'opus', options: [opus, haiku] },
    ]);
    expect(requests).toHaveLength(0);
  } finally {
    finish.resolve();
  }

  await waitForAcpSessionIdle(host, created.sessionId);
  await host.caller.session.prompt({
    ...created,
    prompt: [{ type: 'text', text: 'Next' }],
  });
  await waitForAcpSessionIdle(host, created.sessionId);

  expect(requests.map(({ value }) => value)).toEqual(['opus']);
});
