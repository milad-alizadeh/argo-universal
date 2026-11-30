import { describe, expect, it } from 'vitest';
import { promptText, startConversationWork } from '#mocks/conversation-work';

const fixBuild = 'Fix the build';

const firstJob = 'First job';

const secondJob = 'Second job';

const fixed = '[COMPLETE] Fixed it';

describe('a request for work from the voice', () => {
  it('reaches the Agent as a Prompt from the Conversation, stored in the Feed', async () => {
    const work = await startConversationWork([
      { prompt: fixBuild, messages: [fixed] },
    ]);

    await work.start();
    work.provider.call.requestWork('r1', fixBuild);

    await expect.poll(() => work.prompts.length).toBe(2);
    expect(promptText(work.prompts[1])).toContain(fixBuild);
    await expect.poll(work.promptRows).toMatchObject([
      {
        content: [{ type: 'text', text: expect.stringContaining(fixBuild) }],
        _meta: { argo: { sender: { type: 'conversation' } } },
      },
    ]);
  });

  it('starts a Turn with its own start, Prompt row and stop reason', async () => {
    const work = await startConversationWork([
      { prompt: fixBuild, messages: [fixed] },
    ]);

    await work.start();
    work.provider.call.requestWork('r1', fixBuild);

    await expect.poll(work.turnEnds).toHaveLength(2);
    const [prompt] = await work.promptRows();
    const ends = await work.turnEnds();
    const turnId = String(prompt?.turnId);
    const record = work.turnRecord(turnId);

    expect(record).toMatchObject({
      status: 'ended',
      stopReason: 'end_turn',
      startedAt: expect.anything(),
    });
    expect(ends.at(-1)).toMatchObject({
      turnId,
      _meta: { argo: { turnEnd: { stopReason: 'end_turn' } } },
    });
  });

  // An Agent that compacts its context during a Conversation forgets the first Prompt's instruction, so every Prompt repeats it.
  it('carries the voice instruction to the Agent in every Prompt of a Conversation, and stores a later request as spoken', async () => {
    const work = await startConversationWork([
      { prompt: firstJob, messages: ['[COMPLETE] One'] },
      { prompt: secondJob, messages: ['[COMPLETE] Two'] },
    ]);

    await work.start();
    work.provider.call.requestWork('r1', firstJob);
    await expect.poll(work.turnEnds).toHaveLength(2);
    work.provider.call.requestWork('r2', secondJob);
    await expect.poll(() => work.prompts.length).toBe(3);

    const [, first, second] = work.prompts.map((request) =>
      promptText(request),
    );

    const instruction = /\[STATUS\][\s\S]*\[COMPLETE\][\s\S]*\[ANALYSIS\]/;

    expect(first).toMatch(instruction);
    expect(second).toMatch(instruction);
    expect(second).toContain(secondJob);
    await expect
      .poll(async () => (await work.promptRows())[1])
      .toMatchObject({ content: [{ type: 'text', text: secondJob }] });
  });
});
