import type { PluginTest } from '@argo/plugin-kit/testing';
import { onTestFinished } from 'vitest';
import { headFrom, pullOf } from './github-fixture';
import type { FixturePull } from './github-fixture-types';
import { attach, attachAsPerson } from './journey-calls-fixture';
import {
  caller,
  changesSlot,
  journey,
  rowSlot,
  type Caller,
  type Journey,
} from './journey-fixture';

type Answer =
  ReturnType<PluginTest['slotItems']> extends AsyncGenerator<infer Item>
    ? Item
    : never;

export type OpenChanges = {
  // The Changes Argo draws next: the first answer, then each one that differs from the last.
  next: () => Promise<object[]>;
  // The App leaves the Changes content: the list is aborted and its generator finishes, so what it holds is released.
  close: () => Promise<void>;
};

const changesIn = (answer: Answer | undefined): object[] =>
  Object.values(answer ?? {}).flatMap(({ items }) =>
    items.map(({ item }) => item),
  );

// How long a test waits for the list's next answer before saying it never came.
const answerWaitMs = 20_000;

// The list's next answer, or a failure that says none came, in place of a wait that ends at the test's own timeout.
async function withinTime<Item>(next: Promise<Item>): Promise<Item> {
  const { promise, reject } = Promise.withResolvers<never>();

  const timer = setTimeout(
    () => reject(new Error('The Changes list gave no new answer')),
    answerWaitMs,
  );

  try {
    return await Promise.race([next, promise]);
  } finally {
    clearTimeout(timer);
  }
}

type Answers = ReturnType<PluginTest['slotItems']>;

const listOf = (
  answers: Answers,
  controller: AbortController,
): OpenChanges => ({
  next: async () => changesIn((await withinTime(answers.next())).value),
  close: async () => {
    controller.abort();
    await answers.return(null);
  },
});

// A list an App keeps open while a Session's Changes are visible, as the Workbench or the Inspector does.
export function openChanges(
  { test }: Journey,
  session: Caller = caller,
  slotId: typeof changesSlot | typeof rowSlot = changesSlot,
): OpenChanges {
  const controller = new AbortController();

  const answers = test.slotItems(
    { slotId, contexts: [session] },
    { signal: controller.signal },
  );

  onTestFinished(() => controller.abort());

  return listOf(answers, controller);
}

// Argo's Changes clock, in milliseconds.
const refreshMs = 30_000;

/*
 * The Changes clock ticks once, after the reads in flight have answered. A refresh is as long as a named read's time
 * limit, so jumping the test clock over a read still in flight ends it at that limit, kept as a failure GitHub never gave.
 */
export async function tick({ test }: Journey): Promise<void> {
  await test.settled();
  await test.clock.advance(refreshMs);
}

/*
 * Holds every GitHub call until the returned function lets them through. It first lets the reads in flight land: one
 * that reached GitHub after the stall would hold a later settle, such as `tick`'s, open until the test's own timeout.
 */
export async function stallGitHub(run: Journey): Promise<() => void> {
  await run.test.settled();

  const { promise, resolve } = Promise.withResolvers<void>();

  run.github.stall.until = promise;

  return () => {
    run.github.stall.until = null;
    resolve();
  };
}

// What `argo run github.refresh` answers: the retry.
export async function refreshed(
  { test }: Journey,
  as: Caller = caller,
): ReturnType<PluginTest['operations']['run']> {
  return test.operations.run({ name: 'refresh', caller: as });
}

export const repository = 'owner/repository';

// A head commit a push moves a pull request to.
export const newHead = 'fedcba9876543210fedcba9876543210fedcba98';

// The head of a pull request after a push moved it to `newHead`.
export const pushed = (number: number): FixturePull['head'] => ({
  ...headFrom('owner', `feature-${number}`),
  sha: newHead,
});

// The id the Plugin gives the Change of a pull request of the Project's repository.
export const idOf = (number: number): string =>
  `github:${repository}#${number}`;

// GitHub changes its mind about one pull request.
export function changePull(
  { github }: Journey,
  number: number,
  changes: Partial<FixturePull>,
): void {
  const [key, pull] = pullOf(repository, number, changes);

  github.pulls.set(key, pull);
}

// A signed-in Session with these pull requests attached, in this order.
export async function attached(...numbers: number[]): Promise<Journey> {
  const run = await journey();

  for (const number of numbers) {
    changePull(run, number, {});
    await attach(run, `#${number}`);
  }

  return run;
}

// The same, attached by a person, so no automation is on and only what is drawn reads GitHub.
export async function attachedByPerson(...numbers: number[]): Promise<Journey> {
  const run = await journey();

  for (const number of numbers) {
    changePull(run, number, {});
    await attachAsPerson(run, `#${number}`);
  }

  return run;
}
