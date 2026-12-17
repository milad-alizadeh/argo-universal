import type {
  ForwardedOperation,
  PairedServerRequest,
} from '@repo/contracts/operations/paired-servers';
import { expect, it, vi } from 'vitest';
import type { ConnectionState } from '#features/connection';
import { answerRequest, type PairedPeer } from './paired-operation-relay.web';

const run: PairedServerRequest = {
  type: 'run',
  server: 'mini',
  operation: { id: 'session.list', params: {}, caller: 'user' },
};

type Discovery = PairedPeer['discover'];

function peerOf(
  discover: Discovery,
  state: ConnectionState = 'open',
): PairedPeer {
  return {
    state: () => state,
    discover,
    forward: () => Promise.resolve(['listed']),
  };
}

const slow = (): Promise<{ serverId: string }> =>
  Promise.reject(new DOMException('timed out', 'TimeoutError'));

const answers = (): Promise<{ serverId: string }> =>
  Promise.resolve({ serverId: 'mini' });

const name = 'Milad’s Mac mini';

const servers = [{ id: 'mini', name, serverDevice: false }];

const unavailable = 'Paired Server is unavailable';

it('forwards to the Server when it answers discovery', async () => {
  const peers = new Map([['mini', peerOf(answers)]]);

  await expect(answerRequest(run, { servers, peers })).resolves.toEqual({
    ok: true,
    result: ['listed'],
  });
});

it('asks a Server that was too slow once more, and forwards when the retry answers', async () => {
  const discover = vi
    .fn<Discovery>()
    .mockImplementationOnce(slow)
    .mockImplementationOnce(answers);

  const peers = new Map([['mini', peerOf(discover)]]);

  await expect(answerRequest(run, { servers, peers })).resolves.toEqual({
    ok: true,
    result: ['listed'],
  });
  expect(discover).toHaveBeenCalledTimes(2);
});

it('names the Server that never answered discovery', async () => {
  const peers = new Map([['mini', peerOf(slow)]]);

  await expect(answerRequest(run, { servers, peers })).resolves.toEqual({
    ok: false,
    message: `${unavailable}: ${name} did not answer the App in time; the App’s Device may be busy`,
  });
});

it('names the state of a Connection that is not open, without asking it', async () => {
  const discover = vi.fn<Discovery>(answers);
  const peers = new Map([['mini', peerOf(discover, 'offline')]]);

  await expect(answerRequest(run, { servers, peers })).resolves.toEqual({
    ok: false,
    message: `${unavailable}: the App’s Connection to ${name} is offline`,
  });
  expect(discover).not.toHaveBeenCalled();
});

it('says when the App holds no Connection to the Server', async () => {
  await expect(
    answerRequest(run, { servers, peers: new Map() }),
  ).resolves.toEqual({
    ok: false,
    message: `${unavailable}: the App holds no Connection to ${name}`,
  });
});

it('says when the App does not know the Server at all', async () => {
  await expect(
    answerRequest(
      { ...run, server: 'elsewhere' },
      { servers, peers: new Map() },
    ),
  ).resolves.toEqual({
    ok: false,
    message: `${unavailable}: this App has no paired Server with the id elsewhere`,
  });
});

it('reports a refusal as the Server’s own reason, not as a busy Device', async () => {
  const discover = vi.fn<Discovery>(() =>
    Promise.reject(new Error('Not allowed on this Server')),
  );

  const peers = new Map([['mini', peerOf(discover)]]);

  await expect(answerRequest(run, { servers, peers })).resolves.toEqual({
    ok: false,
    message: `${unavailable}: ${name} refused the App’s discovery: Not allowed on this Server`,
  });
  expect(discover).toHaveBeenCalledTimes(1);
});

const answersFollowThrough = (): ReturnType<Discovery> =>
  Promise.resolve({
    serverId: 'mini',
    remoteStarter: true,
    remoteFollowThrough: true,
  });

const delegatedOperation: ForwardedOperation = {
  id: 'session.new',
  params: { followThrough: true },
  caller: 'session',
  starterSessionId: 'starter',
  starterTurnId: 'turn',
};

const delegated: PairedServerRequest = {
  type: 'run',
  server: 'mini',
  operation: delegatedOperation,
};

it('refuses Follow-through to a Server that cannot report its outcome back, without forwarding', async () => {
  const forward = vi.fn<PairedPeer['forward']>();

  const peers = new Map([
    ['mini', { ...peerOf(answers), forward } satisfies PairedPeer],
  ]);

  await expect(answerRequest(delegated, { servers, peers })).resolves.toEqual({
    ok: false,
    message: expect.stringContaining('cannot report a Follow-through outcome'),
  });
  expect(forward).not.toHaveBeenCalled();
});

it('forwards Follow-through with its starter Turn to a Server that reports outcomes back', async () => {
  const forward = vi.fn<PairedPeer['forward']>(() => Promise.resolve(null));

  const peers = new Map([
    ['mini', { ...peerOf(answersFollowThrough), forward }],
  ]);

  await expect(answerRequest(delegated, { servers, peers })).resolves.toEqual({
    ok: true,
    result: null,
  });
  expect(forward).toHaveBeenCalledWith(delegatedOperation, expect.any(Number));
});
