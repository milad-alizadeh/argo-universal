import { withVoiceInstruction } from '@repo/engine/voice-prompt';
import type { ExpectedOperation } from './operation-eval-measure.mts';

/*
 * What the eval asks an Agent, in a person's words, and the Argo Operation that answers it. None names an
 * Operation id, except where Argo's own instructions already give it, so the Agent has to find the rest.
 */
export type EvalTask = {
  id: string;
  prompt: string;
  expected: ExpectedOperation;
};

export const evalTasks: readonly EvalTask[] = [
  {
    id: 'todo-list',
    prompt:
      'Make a todo list with two steps, "look around" and "report back", then do both briefly.',
    expected: 'session.setTodos',
  },
  {
    id: 'start-session',
    prompt:
      'Start a new Argo Session in this Project, with the same Agent as you and no first prompt. Tell me its id.',
    expected: 'session.new',
  },
  {
    id: 'rename',
    prompt: 'Rename this Argo Session to "Eval rename".',
    expected: 'session.rename',
  },
  {
    id: 'list-projects',
    prompt: 'Which Projects are registered in Argo? List their names.',
    expected: 'project.list',
  },
  {
    id: 'validate-diagram',
    prompt:
      'Is this Mermaid diagram valid? Check it with Argo.\n\nflowchart LR\n  A --> B',
    expected: 'diagram.validate',
  },
  // The tasks below need a param value or nested shape the Agent cannot guess from a param name alone.
  {
    id: 'todo-step',
    prompt:
      'Make a todo list with three steps, "read", "write" and "check". Then mark only the second step as in progress, and stop there.',
    // Setting each step's status in the list itself answers it in one call.
    expected: ['session.setTodoStep', 'session.setTodos'],
  },
  {
    id: 'pause-schedule',
    prompt:
      'Schedule a follow-up in this Argo Session that says "check in" every 15 minutes, then pause that Schedule.',
    expected: 'session.manageSchedule',
  },
  {
    id: 'project-schedule',
    prompt:
      'Add a new Argo scheduled task in this Project, with your own Agent, that runs every weekday at 9:00 with the instructions "Summarize open pull requests". Add it even if one like it already exists.',
    expected: 'project.scheduleCreate',
  },
  {
    id: 'session-config',
    prompt:
      'Start a new Argo Session in this Project with your own Agent and no first prompt, then switch that new Session to a different model it offers.',
    expected: 'session.setConfigOption',
  },
  {
    // What a Voice call sends the Agent: its instruction, then what the person said.
    id: 'voice-start-session',
    prompt: withVoiceInstruction('Start a new session for me in this project.'),
    expected: 'session.new',
  },
];
