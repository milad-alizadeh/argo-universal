import type { ScreenSharePick } from '@repo/contracts';
import { z } from 'zod';

// The helper's answer to one request: the person's answer to the picker, or a picture.
const Reply = z.union([
  z.object({
    id: z.number().int(),
    result: z.enum(['shared', 'declined', 'failed']),
  }),
  z.object({ id: z.number().int(), frame: z.string().min(1).nullable() }),
]);

type Reply = z.infer<typeof Reply>;

// A line the helper wrote, or null when it is not an answer.
function readReply(line: string): Reply | null {
  try {
    const reply = Reply.safeParse(JSON.parse(line));

    return reply.success ? reply.data : null;
  } catch {
    return null;
  }
}

// The running helper, as main sees it: Electron spawns the real one, a test plays a fake.
export type HelperProcess = {
  send: (line: string) => void;
  end: () => void;
  onLine: (listener: (line: string) => void) => void;
  onExit: (listener: () => void) => void;
};

export type ScreenShareHelper = {
  pick: () => Promise<ScreenSharePick>;
  frame: () => Promise<string | null>;
  stop: () => void;
};

type Answer = (reply: Reply | null) => void;

// One helper run: its requests waiting for an answer, which all end unanswered when it exits.
type Run = { process: HelperProcess; waiting: Map<number, Answer> };

function startRun(
  launch: () => HelperProcess,
  exited: (run: Run) => void,
): Run {
  const run: Run = { process: launch(), waiting: new Map() };

  run.process.onLine((line) => {
    const reply = readReply(line);

    if (!reply) return;
    run.waiting.get(reply.id)?.(reply);
    run.waiting.delete(reply.id);
  });
  run.process.onExit(() => {
    for (const answer of run.waiting.values()) answer(null);
    run.waiting.clear();
    exited(run);
  });

  return run;
}

/*
 * The macOS Screen share helper (native/screen-share): Apple's content sharing picker answers with the person's Share
 * or Cancel however long they take, and a picture is taken only when the Agent asks. The helper runs only from a pick
 * until the share stops; it quitting on its own ends the share.
 */
export function screenShareHelper(
  launch: () => HelperProcess,
  onStopped: () => void,
): ScreenShareHelper {
  let run: Run | null = null;
  let shared = false;
  let nextId = 1;

  const exited = (ended: Run): void => {
    if (run !== ended) return;
    run = null;

    if (!shared) return;
    shared = false;
    onStopped();
  };

  const ask = (current: Run, type: 'pick' | 'frame'): Promise<Reply | null> =>
    new Promise((resolve) => {
      const id = nextId;
      nextId += 1;
      current.waiting.set(id, resolve);
      current.process.send(JSON.stringify({ id, type }));
    });

  return {
    pick: async () => {
      run ??= startRun(launch, exited);
      const reply = await ask(run, 'pick');
      const result = reply && 'result' in reply ? reply.result : 'failed';

      if (result === 'shared') shared = true;

      return result;
    },
    frame: async () => {
      if (!run || !shared) return null;
      const reply = await ask(run, 'frame');

      return reply && 'frame' in reply ? reply.frame : null;
    },
    // The helper is told to stop, then its input closes, which ends it; a later pick starts a new one.
    stop: () => {
      shared = false;
      run?.process.send(JSON.stringify({ type: 'stop' }));
      run?.process.end();
      run = null;
    },
  };
}
