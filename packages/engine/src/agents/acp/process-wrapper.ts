/*
 * The wrapper holds group identity after the Agent exits.
 * Losing the Engine IPC channel triggers cleanup even without a stop request.
 */
export const agentProcessWrapper = `
const { spawn } = require('node:child_process');
const stop = () => process.kill(-process.pid, 'SIGKILL');
const report = (code, signal) => {
  if (!process.connected) return stop();
  process.send({ code, signal }, error => { if (error) stop(); });
};

process.on('SIGTERM', () => {});
process.once('disconnect', stop);
process.once('message', ({ command, args, env }) => {
  if (!process.connected) return stop();
  const agent = spawn(command, args, { env, stdio: 'inherit' });
  agent.once('exit', report);
  agent.once('error', error => {
    console.error(error.message);
    report(127, null);
  });
});
if (!process.connected) stop();
`;
