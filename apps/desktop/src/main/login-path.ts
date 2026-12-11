import { homedir } from 'node:os';
import { shellEnvironment } from '@repo/process';

// A Dock launch gets only the system's PATH. The login shell's holds the Node and tools the development App starts the Server with.
export async function adoptLoginShellPath(): Promise<void> {
  const { PATH } = await shellEnvironment(homedir());

  process.env.PATH = PATH;
}
