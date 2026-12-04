import { expect, it } from 'vitest';
import { drawnUntil } from './drawn-again';
import { signedInRoot, project, issueTitle } from './journey-fixture';
import {
  attach,
  barSlot,
  rowSlot,
  watch,
  until,
  itemsOf,
  issuePage,
} from './session-slot-fixture';

it('refreshes attached Session items after an external closure is read by Issue details', async () => {
  const { test, github } = await signedInRoot();
  await attach(test, 'attach');
  await until(watch(test, rowSlot), (answer) =>
    JSON.stringify(itemsOf(answer)).includes('Open'),
  );
  await until(watch(test, barSlot), (answer) =>
    JSON.stringify(itemsOf(answer)).includes('Open'),
  );
  const page = await test.pages.open({ path: issuePage });
  github.closeIssue(42);
  await test.operations.run({
    name: 'checkAgain',
    params: {},
    caller: { projectId: project.id },
  });
  await page.draw();
  expect(page.findText('Reopen Issue')).toBeDefined();

  const row = await until(watch(test, rowSlot), (answer) =>
    JSON.stringify(itemsOf(answer)).includes('Closed'),
  );

  const bar = await until(watch(test, barSlot), (answer) =>
    JSON.stringify(itemsOf(answer)).includes('Closed'),
  );

  expect(itemsOf(row)).toMatchObject([{ tone: 'done' }]);
  expect(itemsOf(bar)).toMatchObject([{ tone: 'done', text: '#42 · Closed' }]);
}, 20_000);

it('refreshes the Issue, its filter list, and open Session Slots after an Act', async () => {
  const { test, github, root } = await signedInRoot();
  const rows = watch(test, rowSlot);
  const bar = watch(test, barSlot);

  await attach(test, 'attach');
  await Promise.all([until(rows, shows('Open')), until(bar, shows('Open'))]);
  const list = await root.press('Open');
  const page = await list.press(issueTitle);

  github.keepIssueEdits();
  await page.press('Close Issue');

  const [closedRow, closedBar] = await Promise.all([
    until(rows, shows('Closed')),
    until(bar, shows('Closed')),
    drawnUntil(page, 'Reopen Issue'),
  ]);

  await list.draw();
  expect(list.findText(issueTitle)).toBeUndefined();
  expect(itemsOf(closedRow)).toMatchObject([{ text: '#42', tone: 'done' }]);
  expect(itemsOf(closedBar)).toMatchObject([
    { text: '#42 · Closed', tone: 'done' },
  ]);
}, 20_000);

const shows =
  (status: string) =>
  (answer: Parameters<typeof itemsOf>[0]): boolean =>
    JSON.stringify(itemsOf(answer)).includes(status);
