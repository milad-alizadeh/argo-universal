import { RequestError } from '@agentclientprotocol/sdk/unstable';
import { expect, it } from 'vitest';
import { sessionOpenError } from './open-error';
import { AgentProcessExitError } from './process';

it('reports a missing command without the spawn error or its paths', () => {
  const stderr = `error: Executable not found in $PATH: "amp"
 syscall: "spawn amp",
 spawnargs: ["--mcp-config", "/Users/someone/.argo/mcp.json"]`;

  expect(sessionOpenError(new AgentProcessExitError(1, null, stderr))).toEqual({
    type: 'failed',
    message:
      "Couldn't start `amp`\n`amp` is not installed. Install it, then send the prompt again.",
  });
});

it('keeps the stderr of an exit that is not a missing command', () => {
  expect(sessionOpenError(new AgentProcessExitError(2, null, 'boom'))).toEqual({
    type: 'failed',
    message: 'Agent exited with status 2\nboom',
  });
});

it("reports a missing command from Node's spawn error by its name alone", () => {
  const stderr = `Error: spawn /Users/someone/.argo/bin/amp ENOENT
    at ChildProcess._handle.onexit (node:internal/child_process:285:19)`;

  expect(sessionOpenError(new AgentProcessExitError(1, null, stderr))).toEqual({
    type: 'failed',
    message:
      "Couldn't start `amp`\n`amp` is not installed. Install it, then send the prompt again.",
  });
});

it("reports Cursor's untrusted folder with the folder it names", () => {
  const refusal = RequestError.invalidRequest(
    { workspacePath: '/Users/someone/code/app' },
    "Workspace Trust Required: /Users/someone/code/app is not trusted. Run 'agent' in this folder interactively to decide.",
  );

  expect(sessionOpenError(refusal)).toEqual({
    type: 'trust-required',
    path: '/Users/someone/code/app',
  });
});

it('keeps any other invalid request as a failure', () => {
  expect(
    sessionOpenError(RequestError.invalidRequest({}, 'Bad request')),
  ).toMatchObject({ type: 'failed' });
});
