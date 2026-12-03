import { requestServerKey } from '#features/connection';
import { PairDeadline } from './pair-deadline';
import { depsOf, type Hook, settle, type Typed } from './pair-hook';
import { pairWithTypedCode } from './pair-with-typed-code';
import { connectionFailure, type TypedOutcome } from './typed-verdict';

/*
 * Pairs with the Server a typed code belongs to (#1502). The page is the entry while the Servers on the network are asked, then the wait on the owner once one has said the code is its own.
 * What the owner typed goes out as typed: whether it can be a code is the pairing's to say, so every mistake is told the same way and the entry stays.
 */
export function typeCode(typed: Typed, hook: Hook): void {
  if (hook.held.running) return;

  const controller = new AbortController();
  hook.held.running = controller;
  hook.held.lastTyped = typed;
  hook.setState({ phase: 'looking' });
  void run(typed, controller, hook);
}

async function run(
  typed: Typed,
  controller: AbortController,
  hook: Hook,
): Promise<void> {
  const { signal } = controller;
  let serverName = typed.host?.trim() ?? '';

  const finish = (outcome: TypedOutcome): void => {
    if (signal.aborted) return;

    controller.abort();
    hook.held.running = null;
    settle(outcome, hook, { serverName, typed: true });
  };

  const deadline = new PairDeadline(signal, (message) =>
    finish({ kind: 'connection-failed', message }),
  );

  try {
    const outcome = await pairWithTypedCode(typed.code, {
      ...depsOf(signal, hook.held),
      requestKey: requestServerKey,
      host: typed.host,
      onFound: (name) => {
        serverName = name;
      },
      onReached: () => {
        if (signal.aborted) return;
        deadline.waitForOwner();
        hook.setState({ phase: 'waiting', serverName });
      },
    });

    finish(outcome);
  } catch (cause) {
    finish(connectionFailure(cause));
  } finally {
    deadline.stop();
    signal.removeEventListener('abort', deadline.stop);
  }
}
