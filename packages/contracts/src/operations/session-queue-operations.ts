import { z } from 'zod';
import {
  SessionSubmitInput,
  SessionQueueInput,
  SessionResumeQueueInput,
} from '../sessions';
import type { OperationDefinition } from './index';

export const queueOperations = {
  'session.submit': {
    id: 'session.submit',
    label: 'Submit Prompt',
    icon: 'message',
    description:
      'Submit a user Prompt from an App, queuing it while the Session is busy or paused.',
    params: SessionSubmitInput,
    result: z.strictObject({}),
    tier: 'act',
    policy: 'person-only',
    keywords: ['prompt', 'queue'],
  },
  'session.queue': {
    id: 'session.queue',
    label: 'Manage Prompt queue',
    icon: 'checklist',
    description: 'Append, edit, delete, reorder or resume Queued Prompts.',
    params: SessionQueueInput,
    result: z.strictObject({}),
    tier: 'act',
    policy: 'person-only',
    keywords: ['queue', 'prompt'],
  },
  'session.resumeQueue': {
    id: 'session.resumeQueue',
    label: 'Resume Prompt queue',
    icon: 'play',
    description:
      'Resume a Session’s paused Prompt queue, as the person’s Resume button does. A Server restart pauses a queue holding delegated results or input, such as Resume delegated results.',
    params: SessionResumeQueueInput,
    result: z.strictObject({}),
    tier: 'act',
    policy: 'allow',
    keywords: ['queue', 'resume', 'paused', 'unpause', 'delegated results'],
  },
} as const satisfies Record<string, OperationDefinition>;
