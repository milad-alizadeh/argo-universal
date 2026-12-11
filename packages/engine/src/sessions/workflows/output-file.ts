import { readFile } from 'node:fs/promises';
import type { WorkflowAgentState, WorkflowProgress } from '@repo/contracts';
import { z } from 'zod';

const agentStates = {
  queued: 'queued',
  pending: 'queued',
  running: 'running',
  done: 'done',
  completed: 'done',
  failed: 'failed',
  error: 'failed',
  cancelled: 'stopped',
  stopped: 'stopped',
  killed: 'stopped',
} as const satisfies Record<string, WorkflowAgentState>;

// A state Claude Code adds later reads as running until its workflow ends.
const agentState = (state: string): WorkflowAgentState =>
  Object.entries(agentStates).find(([key]) => key === state)?.[1] ?? 'running';

const Phase = z.object({
  type: z.literal('workflow_phase'),
  index: z.int(),
  title: z.string(),
});

const Agent = z.object({
  type: z.literal('workflow_agent'),
  label: z.string(),
  phaseIndex: z.int(),
  model: z.string().nullish(),
  state: z.string().transform(agentState),
  tokens: z.int().nullish(),
  durationMs: z.int().nullish(),
});

// Claude Code's file for a finished workflow; entries of other types are skipped.
const OutputFile = z.object({
  totalTokens: z.int().optional(),
  workflowProgress: z.array(
    z.union([Phase, Agent, z.object({ type: z.string() })]),
  ),
});

export type WorkflowOutput = {
  progress: WorkflowProgress;
  tokens?: number;
};

const isPhase = (entry: unknown): entry is z.infer<typeof Phase> =>
  Phase.safeParse(entry).success;

const isAgent = (entry: unknown): entry is z.infer<typeof Agent> =>
  Agent.safeParse(entry).success;

export const readWorkflowOutput = (text: string): WorkflowOutput => {
  const output = OutputFile.parse(JSON.parse(text));
  const entries = output.workflowProgress;

  return {
    tokens: output.totalTokens,
    progress: {
      phases: entries
        .filter(isPhase)
        .map(({ index, title }) => ({ index, title })),
      agents: entries.filter(isAgent).map((agent) => ({
        label: agent.label,
        phaseIndex: agent.phaseIndex,
        model: agent.model ?? null,
        state: agent.state,
        tokens: agent.tokens ?? null,
        durationMs: agent.durationMs ?? null,
      })),
    },
  };
};

export const readWorkflowOutputFile = async (
  path: string,
): Promise<WorkflowOutput> => readWorkflowOutput(await readFile(path, 'utf8'));
