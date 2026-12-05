import { expect, it } from 'vitest';
import { openPromptIn } from './idb-client';

const title = 'Open in “Argo”?';

const promptText = { type: 'StaticText', AXLabel: title };

const open = { type: 'Button', AXLabel: 'Open' };

const cancel = { type: 'Button', AXLabel: 'Cancel' };

const snapshot = (children: readonly object[]): string =>
  JSON.stringify([{ type: 'Application', children }]);

it('identifies the system confirmation by its title and both buttons', () => {
  expect(openPromptIn(snapshot([promptText, cancel, open]))).toBe(title);
});

it('leaves ordinary app text and incomplete snapshots alone', () => {
  expect(openPromptIn(snapshot([promptText, open]))).toBeUndefined();
  expect(openPromptIn('not JSON')).toBeUndefined();
});
