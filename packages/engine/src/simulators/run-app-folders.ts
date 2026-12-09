import { resolve } from 'node:path';
import { readRunFile } from '../runs/run-file';

// Every app folder a Run Configuration's `app.root` names, so discovery reaches apps workspaces do not list.
export async function runAppFolders(checkoutPath: string): Promise<string[]> {
  const file = await readRunFile(checkoutPath).catch(() => ({
    configurations: [],
    groups: {},
  }));

  const roots = file.configurations.flatMap(({ app, cwd }) => {
    const relative = app?.root ?? (app ? cwd : undefined);

    return relative === undefined ? [] : [resolve(checkoutPath, relative)];
  });

  return [...new Set(roots)];
}
