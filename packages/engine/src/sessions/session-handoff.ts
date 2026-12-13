import { lstat, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type HandoffHandover,
  type SessionHandoffInput,
} from '@repo/contracts';
import { TRPCError } from '@trpc/server';
import { waitFor } from 'xstate';
import { requireInstalledAgent } from '../agents';
import { startSessionCreation } from './creation/session-creation';
import { transcriptDocument } from './handoff-transcript';
import { sessionOrigin, userOrigin } from './prompt-sender';
import { requireWritableSession } from './session-command';
import { writeSessionNotice } from './session-notice';
import { startPromptOn } from './session-prompt';
import { readSessionRow } from './session-record';
import type { HandlerSources } from './session-sources';
import { SessionStarter } from './session-starter';
import type { TurnHappening } from './turn-happenings';

type GenerationSources = HandlerSources<
  'readSession' | 'createId' | 'installedAgents' | 'hooks',
  'admit' | 'ready'
>;

type HandoffSources = GenerationSources &
  Parameters<typeof startSessionCreation>[0] &
  HandlerSources<
    'findFeed' | 'findWriter' | 'database' | 'readSession',
    'queued' | 'write'
  >;

type HandoffSource = { sessionId: string; title: string };

type HandoffTurnEnd = Extract<TurnHappening, { type: 'turn.ended' }>;

export async function handoffSession(
  sources: HandoffSources,
  input: SessionHandoffInput,
): Promise<{ sessionId: string }> {
  const source = requireWritableSession(sources.open.queued(input.sessionId));
  const agent = input.agent ?? source.agent;

  // Checked before the summary Turn, so an Agent that is not installed costs nothing.
  requireInstalledAgent(sources.installedAgents, agent);

  try {
    return await continueInNewSession(sources, { ...source, agent }, input);
  } catch (cause) {
    await noticeHandoffFailed(sources, input.sessionId).catch(() => {});
    throw cause;
  }
}

type HandoffOrigin = { agent: string; projectId: string; title: string };

async function continueInNewSession(
  sources: HandoffSources,
  origin: HandoffOrigin,
  input: SessionHandoffInput,
): Promise<{ sessionId: string }> {
  const { sessionId, handover = 'summary' } = input;

  const { path, startedFrom } = await generateHandoff(
    sources,
    { sessionId, title: origin.title },
    handover,
  );

  const creation = await startSessionCreation(
    sources,
    {
      agent: origin.agent,
      projectId: origin.projectId,
      checkout: { type: 'starter' },
      configOptions: [],
      prompt: [{ type: 'text', text: handoffPrompt(handover, path) }],
    },
    {
      ...sessionOrigin(sessionId, origin.title),
      startedFrom: startedFrom ?? undefined,
    },
  );

  const started = await creation.accepted;

  if (!started.turnId)
    throw handoffFailed('The new Session did not accept its initial Prompt.');

  await noticeContinued(sources, sessionId, {
    sessionId: started.sessionId,
    agent: origin.agent,
  });

  return { sessionId: started.sessionId };
}

// The old Session's row that opens the one continuing it.
const noticeContinued = (
  sources: HandoffSources,
  sessionId: string,
  continuedIn: { sessionId: string; agent: string },
): Promise<void> =>
  writeSessionNotice(sources, {
    sessionId,
    notice: {
      id: sources.createId(),
      sessionUpdate: 'notice',
      state: 'settled',
      severity: 'info',
      title: 'Continued in a new Session',
      _meta: { argo: { continuedIn } },
    },
  });

// The Session keeps working when its Handoff fails, so it says so in its Feed.
const noticeHandoffFailed = (
  sources: HandoffSources,
  sessionId: string,
): Promise<void> =>
  writeSessionNotice(sources, {
    sessionId,
    notice: {
      id: sources.createId(),
      sessionUpdate: 'notice',
      state: 'settled',
      severity: 'warning',
      title: 'Handoff failed',
      description: 'The handoff could not be completed.',
    },
  });

const handoffPrompt = (handover: HandoffHandover, path: string): string =>
  handover === 'summary'
    ? `Read the handoff document at ${JSON.stringify(path)} and continue the work it describes.`
    : `Read the transcript at ${JSON.stringify(path)} and continue the work it describes.`;

async function generateHandoff(
  sources: HandoffSources,
  source: HandoffSource,
  handover: HandoffHandover,
): Promise<{ path: string; startedFrom: SessionStarter | null }> {
  const directory = await mkdtemp(join(tmpdir(), 'session-handoff-'));

  const path = join(
    directory,
    `${handover === 'summary' ? 'handoff' : 'transcript'}.md`,
  );

  try {
    const startedFrom =
      handover === 'summary'
        ? await runHandoffTurn(sources, source.sessionId, path)
        : await writeTranscript(sources, source, path);

    const document = await lstat(path).catch(() => null);

    if (!document?.isFile() || document.size === 0)
      throw handoffFailed('The Agent did not write a handoff document.');

    return { path, startedFrom };
  } catch (cause) {
    await rm(directory, { recursive: true, force: true }).catch(() => {});
    throw cause;
  }
}

// Written by Argo from the Feed, with no Turn, so it works for an Agent that is out of credit.
async function writeTranscript(
  sources: HandoffSources,
  { sessionId, title }: HandoffSource,
  path: string,
): Promise<SessionStarter | null> {
  await writeFile(path, transcriptDocument(sources, sessionId, title));

  const row = readSessionRow(
    { database: sources.database, writer: sources.findWriter() },
    sessionId,
  );

  // The new Session continues this one, so it keeps who started this one.
  return SessionStarter.safeParse(row?.startedFrom).data ?? null;
}

async function awaitFinishedTurn(
  actor: Awaited<ReturnType<GenerationSources['open']['ready']>>,
  ended: () => HandoffTurnEnd | undefined,
): Promise<void> {
  await waitFor(actor, () => ended() !== undefined, { timeout: Infinity });

  const ending = ended();

  if (ending?.stopReason !== 'end_turn' || ending.error)
    throw handoffFailed('The Agent did not finish the Handoff Turn.');
}

async function runHandoffTurn(
  sources: GenerationSources,
  sessionId: string,
  path: string,
): Promise<SessionStarter | null> {
  const actor = await sources.open.ready(sessionId, 'session.prompt');
  const turnId = sources.createId();
  let ending: HandoffTurnEnd | undefined;

  const subscription = actor.on('turn.ended', (event) => {
    if (event.turnId === turnId) ending = event;
  });

  try {
    const result = await startPromptOn(sources, actor, {
      input: {
        sessionId,
        prompt: [
          {
            type: 'text',
            text: [
              '/$handoff',
              `Use the handoff skill to write the document to ${JSON.stringify(path)}.`,
              'Summarize the current conversation for a fresh Agent and include a suggested skills section.',
              'Reference existing artifacts by path or URL and redact secrets and personal information.',
              'Report a failure in this Session if you cannot write the document.',
            ].join('\n'),
          },
        ],
        followUpSuggestions: false,
      },
      turn: { id: turnId, sender: userOrigin.sender },
    });

    if (result.status === 'dropped')
      throw handoffFailed('The Prompt was dropped.');

    await awaitFinishedTurn(actor, () => ending);

    // The new Session continues this one, so it keeps who started this one.
    return actor.getSnapshot().context.startedFrom;
  } finally {
    subscription.unsubscribe();
  }
}

const handoffFailed = (message: string): TRPCError =>
  new TRPCError({ code: 'PRECONDITION_FAILED', message });
