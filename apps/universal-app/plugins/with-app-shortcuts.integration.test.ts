import fs from 'node:fs';
import path from 'node:path';
import { startConversationPath as appPath } from '@repo/client/start-conversation-path';
import { describe, expect, it } from 'vitest';
import {
  intentSource,
  linkScheme,
  startConversationPath,
} from './with-app-shortcuts.mjs';

const template = fs.readFileSync(
  path.join(import.meta.dirname, 'app-shortcuts/StartConversationIntent.swift'),
  'utf8',
);

describe('the Start Conversation App Shortcut', () => {
  it('opens the path New Session reads as a request to start a Conversation', () => {
    expect(startConversationPath).toBe(appPath);
  });

  it('opens New Session under the App scheme', () => {
    expect(intentSource(template, 'argo')).toContain(
      'URL(string: "argo://sessions/new?conversation=start")',
    );
  });

  it('opens the production variant under its own scheme', () => {
    expect(
      intentSource(template, ['argo-release', 'app.argo.production']),
    ).toContain('"argo-release://sessions/new?conversation=start"');
  });

  it('leaves no placeholder in the Swift it writes', () => {
    expect(intentSource(template, 'argo')).not.toContain('{{');
  });

  it('refuses an App with no scheme', () => {
    expect(() => linkScheme([])).toThrow(
      'The App Shortcut needs the App to have a scheme',
    );
  });
});
