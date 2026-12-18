import { createRequire } from 'node:module';

const engine = createRequire(
  new URL('../../packages/engine/package.json', import.meta.url),
);

const WebSocket = engine('ws');

// Read only the console history for this Run's local Hermes guest.
const port = Number(process.argv[2]);

const list = await (
  await fetch('http://127.0.0.1:' + port + '/json/list', { redirect: 'error' })
).json();

if (list.length !== 1 || !list[0].title.startsWith('app.argo.dev (Argo Pool '))
  throw new Error('Expected one isolated guest');

const url = new URL(list[0].webSocketDebuggerUrl);

if (
  !['localhost', '127.0.0.1'].includes(url.hostname) ||
  Number(url.port) !== port
)
  throw new Error('Not local');

const ws = new WebSocket(url, { origin: 'http://127.0.0.1:' + port });

ws.onopen = () => ws.send(JSON.stringify({ id: 1, method: 'Runtime.enable' }));

ws.onmessage = ({ data }) => {
  const { method, params, id, error } = JSON.parse(data);

  if (error) throw new Error(JSON.stringify(error));

  if (id === 1) console.log('Hermes console attached');

  if (
    method === 'Runtime.consoleAPICalled' &&
    ['warning', 'warn', 'error'].includes(params.type)
  ) {
    console.log(
      JSON.stringify({
        type: params.type,
        timestamp: params.timestamp,
        message: params.args.map((a) => a.value ?? a.description),
        frames: params.stackTrace?.callFrames.slice(0, 8),
      }),
    );
  }
};

setTimeout(() => ws.close(), 3000);
