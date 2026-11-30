import { z } from 'zod';
import { workflowColumns } from '../columns';

export const WorkflowPhase = z.strictObject({
  index: z.int(),
  title: z.string(),
});

export type WorkflowPhase = z.infer<typeof WorkflowPhase>;

export const WorkflowAgentState = z.enum([
  'queued',
  'running',
  'done',
  'failed',
  'stopped',
]);

export type WorkflowAgentState = z.infer<typeof WorkflowAgentState>;

// One agent of a workflow; it runs inside the workflow, never as a Session of its own.
export const WorkflowAgent = z.strictObject({
  label: z.string(),
  phaseIndex: z.int(),
  model: z.string().nullable(),
  state: WorkflowAgentState,
  tokens: z.int().nullable(),
  durationMs: z.int().nullable(),
});

export type WorkflowAgent = z.infer<typeof WorkflowAgent>;

export const WorkflowProgress = z.strictObject({
  phases: z.array(WorkflowPhase),
  agents: z.array(WorkflowAgent),
});

export type WorkflowProgress = z.infer<typeof WorkflowProgress>;

export const WorkflowRecord = workflowColumns.extend({
  progress: WorkflowProgress,
});

export type WorkflowRecord = z.infer<typeof WorkflowRecord>;

export const WorkflowState = workflowColumns.shape.state;

export type WorkflowState = z.infer<typeof WorkflowState>;

// A workflow the Session's Agent runs in the background, with its phases and agents.
export const Workflow = WorkflowRecord.omit({ progress: true }).extend({
  ...WorkflowProgress.shape,
  durationMs: z.int(),
});

export type Workflow = z.infer<typeof Workflow>;
