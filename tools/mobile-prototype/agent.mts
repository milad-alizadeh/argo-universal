// The simulator's agent: one request a line on stdin, one answer a line on stdout, as
// protocol.mts defines them. Usage: node agent.mts, then for example
//   {"op":"launch","platform":"ios","app":".../Argo.app/Argo","home":".local/ios-home"}
//   {"op":"launch","platform":"android"}
//   {"op":"tap","name":"Settings"}   {"op":"screenshot","path":"/tmp/a.png"}   {"op":"stop"}
import { createInterface } from 'node:readline';
import { AndroidPhone, check as checkAndroid } from './android.mts';
import { check as checkIos, closeCompositor, IosPhone } from './ios.mts';
import {
  type Answer,
  centre,
  type Pair,
  type Phone,
  type Request,
} from './protocol.mts';

type Result = Omit<Extract<Answer, { ok: true }>, 'id' | 'ms' | 'ok'>;

async function launch(
  request: Extract<Request, { op: 'launch' }>,
): Promise<Phone> {
  if (request.platform === 'ios')
    return IosPhone.launch(request.app, request.home, request.link);
  return AndroidPhone.launch(request.scheme ? { scheme: request.scheme } : {});
}

/** Where a tap or hold lands: the place given, or the middle of the named control once it is still. */
async function place(
  phone: Phone,
  target: { name: string; timeout?: number } | { at: Pair },
): Promise<Pair> {
  if ('at' in target) return target.at;
  if (phone instanceof IosPhone)
    return phone.place(target.name, target.timeout);
  return centre(await phone.find(target.name, target.timeout));
}

async function act(phone: Phone, request: Request): Promise<Result> {
  switch (request.op) {
    case 'inspect':
      return { controls: await phone.controls() };
    case 'tap':
    case 'hold': {
      const at = await place(phone, request);
      await phone.touch(
        at,
        at,
        request.op === 'tap' ? 0.06 : (request.seconds ?? 0.8),
      );
      return {};
    }
    case 'drag':
      await phone.touch(request.from, request.to, request.seconds ?? 0.25);
      return {};
    case 'type':
      await phone.type(request.text);
      return {};
    case 'open':
      await phone.open(request.link);
      return {};
    case 'wait':
      return { control: await phone.find(request.name, request.timeout) };
    case 'screenshot':
      await phone.picture(request.path);
      return { path: request.path };
    default:
      throw new Error(`unknown op ${request.op}`);
  }
}

let phone: Phone | undefined;

async function answer(request: Request): Promise<Result> {
  if (request.op === 'check') {
    return {
      report: request.platform === 'ios' ? await checkIos() : checkAndroid(),
    };
  }
  if (request.op === 'launch') {
    await phone?.close();
    phone = undefined;
    phone = await launch(request);
    return {};
  }
  if (!phone) throw new Error('launch an app first');
  if (request.op === 'stop') {
    await phone.close();
    phone = undefined;
    return {};
  }
  return act(phone, request);
}

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  const began = performance.now();
  let id: Request['id'];
  let result: Answer;
  try {
    const request = JSON.parse(line) as Request;
    id = request.id;
    result = { ok: true, ...(await answer(request)) };
  } catch (error) {
    result = { error: error instanceof Error ? error.message : String(error) };
  }
  const timed = {
    ...(id === undefined ? {} : { id }),
    ms: Math.round(performance.now() - began),
    ...result,
  };
  process.stdout.write(`${JSON.stringify(timed)}\n`);
}
await phone?.close();
await closeCompositor();
