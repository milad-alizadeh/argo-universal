import type {
  PromptRequest,
  SessionConfigOption,
} from '@agentclientprotocol/sdk/unstable';
import type { FeedPageOutput } from '@repo/contracts';
import { expect, it } from 'vitest';
import { emptySessionInput, startAcpEngine } from '#mocks/acp-engine';
import { waitForAcpSessionIdle } from '#mocks/acp-feed';
import { closeTestSession } from '#mocks/close-session';
import { configuration } from './restore.test.mocks';

const modelUpdatedTitle = 'Model updated';

const plainSonnet = 'claude-sonnet-4-6';

const sonnetLabel = 'Sonnet 4.6';

const plainOpus = 'claude-opus-5-5';

const claudeSonnet = 'claude-sonnet-4-6[context=200k]';

const staleOpus = 'claude-opus-5-5[context=300k,effort=medium,fast=false]';

const fallbackOpus = 'claude-opus-4-6[context=1m,effort=medium,fast=false]';

const setOptionValue = (
  option: SessionConfigOption,
  value: string | boolean,
): SessionConfigOption => {
  if (option.type === 'boolean' && typeof value === 'boolean')
    return { ...option, currentValue: value };

  if (option.type === 'select' && typeof value === 'string')
    return { ...option, currentValue: value };

  return option;
};

const withOption = (
  options: SessionConfigOption[],
  id: string,
  value: string | boolean,
): SessionConfigOption[] =>
  options.map((option) =>
    option.id === id ? setOptionValue(option, value) : option,
  );

const withoutValue = (
  options: SessionConfigOption[],
  configId: string,
  value: string,
): SessionConfigOption[] =>
  options.map((option) =>
    option.id === configId && option.type === 'select'
      ? {
          ...option,
          options: option.options
            .flatMap((choice) =>
              'value' in choice ? [choice] : choice.options,
            )
            .filter((choice) => choice.value !== value),
        }
      : option,
  );

const withValue = (
  options: SessionConfigOption[],
  configId: string,
  value: string,
): SessionConfigOption[] =>
  options.map((option) =>
    option.id === configId && option.type === 'select'
      ? { ...option, currentValue: value }
      : option,
  );

type NoticeRow = Extract<
  FeedPageOutput['rows'][number],
  { sessionUpdate: 'notice' }
>;

const configNotices = async (
  host: Awaited<ReturnType<typeof startAcpEngine>>,
  sessionId: string,
): Promise<NoticeRow[]> => {
  const feed = await host.caller.feed.page({ sessionId, direction: 'tail' });

  return feed.rows.filter(
    (row): row is NoticeRow =>
      row.sessionUpdate === 'notice' &&
      (row.title === modelUpdatedTitle ||
        row.title === 'Configuration updated'),
  );
};

it.each(['model', 'mode'] as const)(
  'launches with the Agent default when the stored %s is no longer offered, keeps other options, and posts a Feed Notice',
  async (configId) => {
    const prompts: PromptRequest[] = [];
    const value = configId === 'model' ? 'small' : 'read-only';
    const expectedDefault = configId === 'model' ? 'large' : 'code';
    const keptConfigId = configId === 'model' ? 'mode' : 'model';
    const keptValue = configId === 'model' ? 'read-only' : 'small';
    const unavailable = withoutValue(configuration, configId, value);

    const host = await startAcpEngine({
      steps: [],
      configOptions: configuration,
      responses: {
        'session/prompt': [{ requests: prompts }, { requests: prompts }],
        'session/resume': [
          { result: { configOptions: unavailable } },
          {
            result: {
              configOptions: withValue(unavailable, keptConfigId, keptValue),
            },
          },
        ],
        'session/set_config_option': [
          {
            result: {
              configOptions: withValue(configuration, configId, value),
            },
          },
          {
            result: {
              configOptions: withValue(
                withValue(configuration, configId, value),
                keptConfigId,
                keptValue,
              ),
            },
          },
          {
            result: {
              configOptions: withValue(unavailable, keptConfigId, keptValue),
            },
          },
        ],
      },
    });

    const created = await host.caller.session.new({
      ...emptySessionInput,
      prompt: [{ type: 'text', text: 'First' }],
    });

    await waitForAcpSessionIdle(host, created.sessionId);
    await host.caller.session.setConfigOption({
      ...created,
      configId,
      type: 'id',
      value,
    });
    await host.caller.session.setConfigOption({
      ...created,
      configId: keptConfigId,
      type: 'id',
      value: keptValue,
    });
    await closeTestSession(host, created);

    await host.caller.session.open(created);

    expect(
      (await host.caller.session.get(created)).configOptions,
    ).toMatchObject(
      expect.arrayContaining([
        expect.objectContaining({ configId, currentValue: expectedDefault }),
        expect.objectContaining({
          configId: keptConfigId,
          currentValue: keptValue,
        }),
      ]),
    );

    await expect
      .poll(() => configNotices(host, created.sessionId))
      .toEqual([
        expect.objectContaining({
          sessionUpdate: 'notice',
          state: 'settled',
          description: expect.stringContaining(value),
        }),
      ]);

    const [notice] = await configNotices(host, created.sessionId);

    expect(notice?.description).toContain(expectedDefault);

    await host.caller.session.prompt({
      ...created,
      prompt: [{ type: 'text', text: 'Still works' }],
    });
    await waitForAcpSessionIdle(host, created.sessionId);
    expect(prompts).toHaveLength(2);

    // The replacement was persisted, so a second reopen does not post another notice.
    await closeTestSession(host, created);
    await host.caller.session.open(created);
    await expect
      .poll(() => configNotices(host, created.sessionId))
      .toHaveLength(1);
  },
);

it('picks the closest model in the same family on restore and keeps other options', async () => {
  const modeOption: SessionConfigOption = {
    id: 'mode',
    name: 'Mode',
    category: 'mode',
    type: 'select',
    currentValue: 'code',
    options: [
      { value: 'code', name: 'Code' },
      { value: 'read-only', name: 'Read-only' },
    ],
  };

  const initialOptions: SessionConfigOption[] = [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: claudeSonnet,
      options: [
        { value: claudeSonnet, name: sonnetLabel },
        { value: staleOpus, name: 'Opus 5.5' },
      ],
    },
    modeOption,
  ];

  const restartedOptions: SessionConfigOption[] = [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: claudeSonnet,
      options: [
        { value: claudeSonnet, name: sonnetLabel },
        {
          value: 'claude-opus-4-6[context=1m,effort=high,fast=false]',
          name: 'Opus 4.6 High',
        },
        { value: fallbackOpus, name: 'Opus 4.6 Medium' },
      ],
    },
    modeOption,
  ];

  const host = await startAcpEngine({
    steps: [],
    configOptions: initialOptions,
    responses: {
      'session/resume': [{ result: { configOptions: restartedOptions } }],
    },
  });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);
  await host.caller.session.setConfigOption({
    ...created,
    configId: 'model',
    type: 'id',
    value: staleOpus,
  });
  await host.caller.session.setConfigOption({
    ...created,
    configId: 'mode',
    type: 'id',
    value: 'read-only',
  });
  await closeTestSession(host, created);

  await host.caller.session.open(created);

  expect((await host.caller.session.get(created)).configOptions).toMatchObject([
    { configId: 'model', currentValue: fallbackOpus },
    { configId: 'mode', currentValue: 'read-only' },
  ]);

  await expect
    .poll(() => configNotices(host, created.sessionId))
    .toEqual([
      expect.objectContaining({
        sessionUpdate: 'notice',
        state: 'settled',
        title: modelUpdatedTitle,
        description: expect.stringContaining(staleOpus),
      }),
    ]);

  const [notice] = await configNotices(host, created.sessionId);

  expect(notice?.description).toContain(fallbackOpus);
});

it('still launches when the Agent rejects set_config_option during restore', async () => {
  const host = await startAcpEngine({
    steps: [],
    configOptions: configuration,
    responses: {
      'session/resume': [{ result: { configOptions: configuration } }],
      'session/set_config_option': [
        {
          result: {
            configOptions: withValue(configuration, 'model', 'small'),
          },
        },
        { error: { code: -32602, message: 'Unsupported model' } },
      ],
    },
  });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);
  await host.caller.session.setConfigOption({
    ...created,
    configId: 'model',
    type: 'id',
    value: 'small',
  });
  await closeTestSession(host, created);

  await expect(host.caller.session.open(created)).resolves.toEqual({});

  expect((await host.caller.session.get(created)).configOptions).toMatchObject(
    expect.arrayContaining([
      expect.objectContaining({ configId: 'model', currentValue: 'large' }),
    ]),
  );

  await expect
    .poll(() => configNotices(host, created.sessionId))
    .toEqual([
      expect.objectContaining({
        sessionUpdate: 'notice',
        state: 'settled',
        title: modelUpdatedTitle,
        description: expect.stringContaining('small'),
      }),
    ]);

  const [notice] = await configNotices(host, created.sessionId);

  expect(notice?.description).toContain('large');
});

it('migrates bracketed config values into the plain base value plus matching separate options', async () => {
  const initialOptions: SessionConfigOption[] = [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: staleOpus,
      options: [
        { value: claudeSonnet, name: sonnetLabel },
        { value: staleOpus, name: 'Opus 5.5' },
      ],
    },
    {
      id: 'effort',
      name: 'Effort',
      type: 'select',
      currentValue: 'high',
      options: [
        { value: 'low', name: 'Low' },
        { value: 'medium', name: 'Medium' },
        { value: 'high', name: 'High' },
      ],
    },
  ];

  const plainOptions: SessionConfigOption[] = [
    {
      id: 'model',
      name: 'Model',
      category: 'model',
      type: 'select',
      currentValue: plainSonnet,
      options: [
        { value: plainSonnet, name: sonnetLabel },
        { value: plainOpus, name: 'Opus 5.5' },
      ],
    },
    {
      id: 'context',
      name: 'Context',
      type: 'select',
      currentValue: '200k',
      options: [
        { value: '200k', name: '200k' },
        { value: '300k', name: '300k' },
        { value: '1m', name: '1m' },
      ],
    },
    {
      id: 'effort',
      name: 'Effort',
      type: 'select',
      currentValue: 'low',
      options: [
        { value: 'low', name: 'Low' },
        { value: 'medium', name: 'Medium' },
        { value: 'high', name: 'High' },
      ],
    },
    {
      id: 'fast',
      name: 'Fast',
      type: 'boolean',
      currentValue: true,
    },
  ];

  const afterModel = withOption(plainOptions, 'model', plainOpus);

  const afterContext = withOption(afterModel, 'context', '300k');

  const afterFast = withOption(afterContext, 'fast', false);

  const afterEffort = withOption(afterFast, 'effort', 'high');

  const host = await startAcpEngine({
    steps: [],
    configOptions: initialOptions,
    responses: {
      'session/resume': [{ result: { configOptions: plainOptions } }],
      'session/set_config_option': [
        { result: { configOptions: afterModel } },
        { result: { configOptions: afterContext } },
        { result: { configOptions: afterFast } },
        { result: { configOptions: afterEffort } },
      ],
    },
  });

  const created = await host.caller.session.new({
    ...emptySessionInput,
    prompt: [{ type: 'text', text: 'First' }],
  });

  await waitForAcpSessionIdle(host, created.sessionId);
  await closeTestSession(host, created);

  await expect(host.caller.session.open(created)).resolves.toEqual({});

  expect((await host.caller.session.get(created)).configOptions).toMatchObject([
    expect.objectContaining({
      configId: 'model',
      currentValue: plainOpus,
    }),
    expect.objectContaining({
      configId: 'context',
      currentValue: '300k',
    }),
    expect.objectContaining({
      configId: 'effort',
      currentValue: 'high',
    }),
    expect.objectContaining({
      configId: 'fast',
      currentValue: false,
    }),
  ]);
});
