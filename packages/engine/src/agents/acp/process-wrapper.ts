// The wrapper keeps the group owned until cleanup, even if the Agent exits first.
// Its IPC channel also releases the group if the Engine dies without stopping it.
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
