/* eslint-disable -- a local, untracked harness; never committed. */
/*
 * Local, untracked profiling harness: a fixture Server whose only Conversation provider answers the App's real WebRTC
 * offer and keeps a synthetic voice call going for as long as the App stays on it.
 *
 *   cd tools && node --import tsx perf/conversation-soak.local.mts [--self-test]
 *
 * The iOS App offers an Opus audio track and an `oai-events` data channel (phone-conversation-environment.native.ts).
 * It has no PCM path, so the provider here answers with a werift peer that sends Opus RTP: a 12 s loop of 2 s silence,
 * 5 s of a 220 Hz tone and 5 s silence, with the transcript and speaking events a real call reports. No work request.
 *
 * One file, two roles: the driver (seed, start, pair, self-test, stop) and, with SOAK_ROLE=engine, the Engine it starts.
 *
 * `--self-test=browser` runs the same check with headless Chromium as the offerer: libwebrtc, as on the phone.
 *
 * Environment: SOAK_PORT fixes the Server's port; PERF_SESSIONS (100) and PERF_FEED_ROWS (100) pick the seed tier;
 * SOAK_TALLY_MS (30000) is how often the Engine logs its tally.
 */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type * as Werift from '../../packages/engine/node_modules/werift/lib/webrtc/src/index.js';

const repository = path.resolve(import.meta.dirname, '../..');

/*
 * Workspace modules are loaded untyped on purpose: a typed import would pull the Engine's sources into
 * `tsc -p perf`, which checks them under this folder's stricter options and fails on files this harness never touches.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const load = (specifier: string): Promise<any> => import(specifier);

type ProviderEvent = { type: string; [field: string]: unknown };

const werift = createRequire(
  path.join(repository, 'packages/engine/package.json'),
)('werift') as typeof Werift;

const frameMs = 20;

const sampleRate = 48_000;

const samplesPerFrame = (sampleRate * frameMs) / 1000;

// The loop, in 20 ms frames: the person "speaks" in the leading silence, the voice over the tone.
const cycle = {
  frames: 600,
  personStarts: 25,
  personEnds: 75,
  voiceStarts: 100,
  voiceEnds: 350,
  wordEvery: 25,
} as const;

const hostOnly = { iceServers: [], iceUseDefaultStunServer: false };

const opus = (): Werift.RTCRtpCodecParameters =>
  new werift.RTCRtpCodecParameters({
    mimeType: 'audio/opus',
    clockRate: sampleRate,
    channels: 2,
  });

const peerOptions = (): Partial<Werift.PeerConfig> => ({
  ...hostOnly,
  codecs: { audio: [opus()] },
});

const rtpOf = (frame: Buffer, index: number): Werift.RtpPacket =>
  new werift.RtpPacket(
    new werift.RtpHeader({
      payloadType: 111,
      sequenceNumber: index % 65_536,
      timestamp: (index * samplesPerFrame) % 4_294_967_296,
      marker: index === 0,
    }),
    frame,
  );

// Sends one frame per 20 ms of wall time, catching up after a stalled event loop and never bursting more than a second.
function pace(send: (index: number) => void): () => void {
  const started = performance.now();
  let next = 0;

  const timer = setInterval(() => {
    const due = Math.floor((performance.now() - started) / frameMs);

    if (due - next > 50) next = due - 50;

    while (next <= due) {
      send(next);
      next += 1;
    }
  }, frameMs / 2);

  return () => clearInterval(timer);
}

const readFrames = (file: string): Buffer[] => {
  const bytes = readFileSync(file);
  const frames: Buffer[] = [];

  for (let at = 0; at < bytes.length; ) {
    const size = bytes.readUInt16LE(at);
    frames.push(bytes.subarray(at + 2, at + 2 + size));
    at += 2 + size;
  }

  return frames;
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function gathered(peer: Werift.RTCPeerConnection): Promise<void> {
  const limit = Date.now() + 3000;

  while (peer.iceGatheringState !== 'complete' && Date.now() < limit)
    await sleep(20);
}

// ---------------------------------------------------------------------------------------------------------------
// The Engine role: apps/server/mocks/e2e-engine.ts with the soak provider in place of `conversationProvider: null`.
// ---------------------------------------------------------------------------------------------------------------

async function runEngine(): Promise<void> {
  const { openDatabase } = await load('@repo/db');
  const { composeEngine } = await load('@repo/engine/compose');
  const runtime = await load('@repo/engine/server-runtime');
  const fixtures = await load('@repo/mocks/agent/app-fixtures');
  const installation = await load('@repo/mocks/registry/installation');
  const registry = await load('@repo/mocks/registry/port');
  const scripted = await load('@repo/mocks/registry/scripted');


  const environment = (name: string): string => {
    const value = process.env[name];

    if (!value) throw new Error(`${name} is not set`);

    return value;
  };

  const home = runtime.resolveRuntimeDirectory();
  const port = Number(environment('ARGO_SERVER_PORT'));
  const frames = readFrames(environment('SOAK_FRAMES'));
  const tallyFile = environment('SOAK_TALLY_FILE');
  const tallyMs = Number(process.env.SOAK_TALLY_MS ?? 30_000);
  const startedAt = new Date().toISOString();
  const up = performance.now();

  const version = (
    JSON.parse(
      readFileSync(path.join(repository, 'apps/server/package.json'), 'utf8'),
    ) as { version: string }
  ).version;

  const tally = {
    callsOpen: 0,
    callsStarted: 0,
    connected: 0,
    sent: 0,
    received: 0,
    cycles: 0,
  };

  const words =
    'This is the synthetic soak voice speaking over a two hundred and twenty hertz tone so the call stays busy'.split(
      ' ',
    );

  class SoakCall {
    private readonly listeners = new Set<(event: ProviderEvent) => void>();
    private readonly backlog: ProviderEvent[] = [];
    private stopAudio: (() => void) | undefined;
    private ended = false;

    public constructor(
      public readonly answer: string,
      private readonly peer: Werift.RTCPeerConnection,
      private readonly voice: Werift.MediaStreamTrack,
    ) {
      tally.callsOpen += 1;
      tally.callsStarted += 1;
      peer.connectionStateChange.subscribe((state) => this.peerState(state));
    }

    public listen(listener: (event: ProviderEvent) => void): () => void {
      this.listeners.add(listener);

      for (const event of this.backlog.splice(0)) listener(event);

      return () => this.listeners.delete(listener);
    }

    public reply(): void {}

    public tell(): void {}

    public end(): void {
      if (this.ended) return;

      this.ended = true;
      tally.callsOpen -= 1;
      this.stopAudio?.();
      void this.peer.close().catch(() => {});
    }

    private emit(event: ProviderEvent): void {
      if (this.ended) return;

      if (this.listeners.size === 0) this.backlog.push(event);

      for (const listener of this.listeners) listener(event);
    }

    private peerState(state: string): void {
      if (state === 'connected' && !this.stopAudio && !this.ended) {
        tally.connected += 1;
        this.emit({ type: 'status', status: 'connected' });
        this.stopAudio = pace((index) => this.frame(index));
      }

      if (state === 'failed') {
        this.emit({ type: 'closed', reason: 'lost', why: 'The soak peer failed' });
        this.end();
      }
    }

    private frame(index: number): void {
      const at = index % cycle.frames;
      const frame = frames[at % frames.length];

      if (!frame) return;

      this.voice.writeRtp(rtpOf(frame, index));
      tally.sent += 1;
      this.report(Math.floor(index / cycle.frames) + 1, at);
    }

    // What a real call reports around one utterance of each side. Never a work request.
    private report(turn: number, at: number): void {
      const person = `soak-person-${turn}`;
      const voice = `soak-voice-${turn}`;
      const said = `Soak utterance ${turn}: keep the call open and keep listening.`;

      if (at === cycle.personStarts) {
        this.emit({ type: 'person.speaking', speaking: true });
        this.emit({
          type: 'person.transcript',
          id: person,
          text: `Soak utterance ${turn}`,
          final: false,
        });
      }

      if (at === cycle.personEnds) {
        this.emit({ type: 'person.speaking', speaking: false });
        this.emit({ type: 'person.transcript', id: person, text: said, final: true });
        this.emit({ type: 'person.turn.completed', id: person, text: said });
      }

      if (at === cycle.voiceStarts) this.emit({ type: 'speaking', speaking: true });

      if (
        at >= cycle.voiceStarts &&
        at < cycle.voiceEnds &&
        (at - cycle.voiceStarts) % cycle.wordEvery === 0
      ) {
        const count = ((at - cycle.voiceStarts) / cycle.wordEvery + 1) * 2;

        this.emit({
          type: 'voice.transcript',
          id: voice,
          text: `Turn ${turn}. ${words.slice(0, count).join(' ')}`,
          final: false,
        });
      }

      if (at === cycle.voiceEnds) {
        this.emit({
          type: 'voice.transcript',
          id: voice,
          text: `Turn ${turn}. ${words.join(' ')}.`,
          final: true,
        });
        this.emit({ type: 'voice.turn.completed', id: voice });
        this.emit({ type: 'speaking', speaking: false });
        tally.cycles += 1;
      }
    }
  }

  async function startCall(offer: string): Promise<SoakCall> {
    const peer = new werift.RTCPeerConnection(peerOptions());
    const voice = new werift.MediaStreamTrack({ kind: 'audio' });
    const transceiver = peer.addTransceiver(voice, { direction: 'sendrecv' });

    transceiver.onTrack.subscribe((track) => {
      track.onReceiveRtp.subscribe(() => {
        tally.received += 1;
      });
    });

    try {
      await peer.setRemoteDescription({ type: 'offer', sdp: offer });

      const description = await peer.setLocalDescription(
        await peer.createAnswer(),
      );

      const answer = description.toSdp().sdp || peer.localDescription?.sdp;

      if (!answer) throw new Error('The soak peer made no answer');

      return new SoakCall(answer, peer, voice);
    } catch (caught) {
      void peer.close().catch(() => {});
      console.error('[soak] could not answer the offer:', caught);
      throw caught;
    }
  }

  const soakVoice = { id: 'soak', label: 'Soak tone' };

  const provider = {
    id: 'soak',
    label: 'Soak voice (synthetic)',
    experimental: false,
    availability: () => Promise.resolve({ usable: true }),
    voices: () =>
      Promise.resolve({ voice: soakVoice.id, language: 'auto', voices: [soakVoice] }),
    chooseVoice: () => Promise.resolve(),
    chooseLanguage: () => Promise.resolve(),
    start: (request: { offer: string }) => startCall(request.offer),
  };

  const logTally = (): void => {
    const seconds = Math.round((performance.now() - up) / 1000);

    console.log(
      `[soak] calls open ${tally.callsOpen} (started ${tally.callsStarted}, connected ${tally.connected}) | up ${seconds} s | audio packets sent ${tally.sent} | microphone packets received ${tally.received} | voice turns ${tally.cycles}`,
    );
    writeFileSync(tallyFile, JSON.stringify({ ...tally, seconds }));
  };

  setInterval(logTally, tallyMs);

  // A driver killed outright leaves this Engine behind; it stops itself once its parent is gone.
  const parent = process.ppid;

  setInterval(() => {
    if (process.ppid !== parent) process.kill(process.pid, 'SIGTERM');
  }, 2000).unref();

  const options = fixtures.AppFixtureAgents.parse(
    JSON.parse(process.env.ARGO_E2E_AGENTS ?? '{}'),
  );

  const seed = openDatabase(path.join(home, 'argo.db'));

  const save = seed.$client.prepare(
    'INSERT OR IGNORE INTO agent_servers (id) VALUES (?)',
  );

  for (const identity of fixtures.fixtureAgents) {
    if (fixtures.AppFixtureOptions.parse(options[identity.agent] ?? {}).installed)
      save.run(identity.agent);
  }

  seed.$client.close();

  const engine = composeEngine({
    cliEntry: path.join(repository, 'apps/cli/bin/argo.mjs'),
    home,
    port,
    version,
    firstPartyPluginsDirectory: path.join(home, 'shipped-plugins'),
    pluginNetwork: undefined,
    startedAt,
    now: Date.now,
    createId: randomUUID,
    report: (message: { type: string; port: number }) => {
      if (message.type !== 'ready') return;

      writeFileSync(path.join(home, 'fixture-started'), 'started');
      runtime.writeServerAddress(home, {
        pid: process.pid,
        port: message.port,
        version,
        startedAt,
      });
    },
    conversationProvider: provider,
    installationPorts: installation.createInstallationPorts({
      packageName: 'example-agent',
      downloads: scripted.scriptedDownloads(options),
      scenarioPath: environment('ARGO_E2E_INSTALLATION_PATH'),
    }),
    fetchAgents: registry.createFileAgentsFetcher(
      environment('ARGO_E2E_REGISTRY_PATH'),
    ),
  });

  const finish = (exitCode: number): never => {
    runtime.removeServerAddress(home, process.pid);
    process.exit(exitCode);
  };

  engine.subscribe({
    complete: (): never => finish(engine.getSnapshot().output?.exitCode ?? 1),
    error: (error: unknown): never => {
      console.error(error);

      return finish(1);
    },
  });

  engine.start();
}

// ---------------------------------------------------------------------------------------------------------------
// The driver role.
// ---------------------------------------------------------------------------------------------------------------

// The loop's sound as PCM16 mono: silence, a 220 Hz tone under a slow amplitude envelope, silence.
function loopPcm(): Buffer {
  const total = cycle.frames * samplesPerFrame;
  const from = cycle.voiceStarts * samplesPerFrame;
  const to = cycle.voiceEnds * samplesPerFrame;
  const pcm = Buffer.alloc(total * 2);
  const edge = sampleRate * 0.05;

  for (let sample = from; sample < to; sample += 1) {
    const t = (sample - from) / sampleRate;
    const fade = Math.min(1, (sample - from) / edge, (to - sample) / edge);
    const envelope = 0.2 + 0.15 * Math.sin(2 * Math.PI * 0.4 * t);
    const value = Math.sin(2 * Math.PI * 220 * t) * envelope * fade;

    pcm.writeInt16LE(Math.round(value * 32_767), sample * 2);
  }

  return pcm;
}

// The Opus packets of an Ogg stream, without its two header packets.
function oggPackets(ogg: Buffer): Buffer[] {
  const packets: Buffer[] = [];
  let parts: Buffer[] = [];

  for (let at = 0; at + 27 <= ogg.length; ) {
    if (ogg.toString('latin1', at, at + 4) !== 'OggS')
      throw new Error('ffmpeg wrote something that is not Ogg');

    const segments = ogg.readUInt8(at + 26);
    let data = at + 27 + segments;

    for (let segment = 0; segment < segments; segment += 1) {
      const size = ogg.readUInt8(at + 27 + segment);
      parts.push(ogg.subarray(data, data + size));
      data += size;

      if (size < 255) {
        packets.push(Buffer.concat(parts));
        parts = [];
      }
    }

    at = data;
  }

  return packets.slice(2);
}

function encodeLoop(): Promise<Buffer[]> {
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn(
      'ffmpeg',
      [
        ...['-hide_banner', '-loglevel', 'error'],
        ...['-f', 's16le', '-ar', String(sampleRate), '-ac', '1', '-i', 'pipe:0'],
        ...['-c:a', 'libopus', '-b:a', '32k', '-application', 'voip'],
        ...['-frame_duration', String(frameMs), '-f', 'ogg', 'pipe:1'],
      ],
      { stdio: ['pipe', 'pipe', 'inherit'] },
    );

    const chunks: Buffer[] = [];

    ffmpeg.on('error', () =>
      reject(new Error('ffmpeg with libopus is needed to encode the voice (brew install ffmpeg)')),
    );
    ffmpeg.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    ffmpeg.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited with ${code}`));

      resolve(oggPackets(Buffer.concat(chunks)).slice(0, cycle.frames));
    });
    ffmpeg.stdin.end(loopPcm());
  });
}

const writeFrames = (file: string, frames: Buffer[]): void => {
  writeFileSync(
    file,
    Buffer.concat(
      frames.flatMap((frame) => {
        const size = Buffer.alloc(2);
        size.writeUInt16LE(frame.length);

        return [size, frame];
      }),
    ),
  );
};

async function runDriver(): Promise<void> {
  const browserTest = process.argv.includes('--self-test=browser');
  const selfTest = browserTest || process.argv.includes('--self-test');
  const { writePairingInvite, pairingTicketLifetimeMs } = await load('@repo/contracts');
  const { readServerAddress } = await load('@repo/engine/server-runtime');
  const { findFreePort } = await load('@repo/mocks/network/free-port');
  const { startChild } = await load('@repo/process');
  const bundle = await load('../../e2e/engine-bundle.ts');
  const setup = await load('../../e2e/own-server-setup.ts');
  const { connectOwner } = await load('../../e2e/owner.ts');
  const { seedDatabase } = await load('./seed-database.mts');
  const { seedConfiguration } = await load('./seed-options.mts');
  const { withTemplateSession } = await load('./template-session.mts');

  const directory = await mkdtemp(path.join(os.tmpdir(), 'argo-soak-'));
  let engine: ReturnType<typeof startChild> | undefined;
  let owner: ReturnType<typeof connectOwner> | undefined;
  let stopping = false;

  // Stops the Engine and its group, removes the temp directory, and exits whatever is still holding the loop open.
  async function stop(exitCode: number): Promise<never> {
    if (stopping) return new Promise<never>(() => {});

    stopping = true;
    owner?.close();

    if (engine) {
      const forced = setTimeout(() => {
        if (engine?.pid) process.kill(engine.pid, 'SIGKILL');
      }, 8000);

      await engine.stop(5000).catch(() => {});
      clearTimeout(forced);
    }

    await rm(directory, { recursive: true, force: true });
    console.log('Stopped.');
    process.exit(exitCode);
  }

  process.once('SIGINT', () => void stop(0));
  process.once('SIGTERM', () => void stop(0));

  try {
    if (!existsSync(bundle.engineBundlePath)) {
      console.log('Building the E2E Engine bundle (once)...');
      await bundle.default();
    }

    const requested = seedConfiguration({
      sessions: process.env.PERF_SESSIONS ?? 100,
      feedRows: process.env.PERF_FEED_ROWS ?? 100,
    } as Parameters<typeof seedConfiguration>[0]);

    console.log(
      `Seeding ${requested.sessions} Sessions, ${requested.feedRows} Feed rows in ${directory} ...`,
    );
    await withTemplateSession(directory);
    await seedDatabase(path.join(directory, 'server-home', 'argo.db'), requested);

    const framesFile = path.join(directory, 'soak-voice.bin');
    const tallyFile = path.join(directory, 'soak-tally.json');
    const frames = await encodeLoop();

    if (frames.length < cycle.frames)
      throw new Error(`ffmpeg wrote ${frames.length} Opus frames, not ${cycle.frames}`);

    writeFrames(framesFile, frames);

    const paths = await setup.prepareServer(directory, {}, {});
    const port = Number(process.env.SOAK_PORT) || (await findFreePort());

    engine = startChild(
      {
        label: 'Soak Server',
        entry: fileURLToPath(import.meta.url),
        execArgv: ['--import', import.meta.resolve('tsx')],
        cwd: path.join(repository, 'apps/server'),
        env: {
          ...setup.fixtureEnvironment(paths, {}),
          ARGO_HOME: paths.home,
          ARGO_E2E_NO_PROJECTS: '0',
          ARGO_SERVER_PORT: String(port),
          ARGO_E2E_AUTH_EPOCH: randomUUID(),
          NODE_PATH: undefined,
          SOAK_ROLE: 'engine',
          SOAK_FRAMES: framesFile,
          SOAK_TALLY_FILE: tallyFile,
          ...(selfTest && { SOAK_TALLY_MS: '10000' }),
        },
      },
      { output: 'inherit' },
    );

    const started = engine;
    let exited = false;

    void started.exited.then(() => {
      exited = true;

      if (!stopping) {
        console.error('The soak Server exited.');
        void stop(1);
      }
    });

    const limit = Date.now() + 180_000;

    while (readServerAddress(paths.home)?.port !== port) {
      if (exited) throw new Error('The soak Server exited before it was ready');

      if (Date.now() > limit) throw new Error('The soak Server did not start');

      await sleep(200);
    }

    const serverUrl = `ws://127.0.0.1:${port}`;

    console.log(`Server: ${serverUrl}`);
    console.log(`Server HTTP: http://127.0.0.1:${port}   pid ${started.pid}   home ${paths.home}`);

    const connected = connectOwner(serverUrl);
    owner = connected;

    const settings = await connected.client.conversation.getSettings.query({});

    console.log(
      `Conversation provider: ${settings.provider} (${settings.providers.map(({ id, availability }: { id: string; availability: { usable: boolean } }) => `${id}${availability.usable ? '' : ' unusable'}`).join(', ')}), Conversations ${settings.enabled ? 'on' : 'OFF'}`,
    );

    // The owner's side of the pair sheet: a fresh link whenever the last Ticket has run out, and Allow for whoever asks.
    let paired = 0;

    const mint = async (): Promise<void> => {
      const { invite, expiresAt } = await connected.client.pairing.mint.mutate();

      console.log(
        `Pair link: argo://pair?invite=${encodeURIComponent(writePairingInvite(invite))}&host=127.0.0.1&port=${port}`,
      );
      console.log(
        `  (good until ${new Date(expiresAt).toLocaleTimeString()}; a new link is printed when it runs out. xcrun simctl openurl <udid> '<link>')`,
      );
    };

    connected.client.pairing.registered.subscribe(undefined, {
      onData: (registration: { deviceId: string; claimedName: string; claimedPlatform: string }) => {
        void connected.client.pairing.allow
          .mutate({ deviceId: registration.deviceId })
          .then(() => {
            paired += 1;
            console.log(
              `Paired: ${registration.claimedName} (${registration.claimedPlatform}, ${registration.deviceId})`,
            );
          })
          .catch((error: unknown) => console.error('Could not allow the Device:', error));
      },
      onError: (error: unknown) => console.error('The pairing stream failed:', error),
    });

    await mint();

    const reminting = setInterval(() => {
      if (paired === 0 && !stopping) void mint().catch(() => {});
    }, pairingTicketLifetimeMs - 10_000);

    if (selfTest) {
      clearInterval(reminting);

      const passed = browserTest
        ? await runBrowserTest(connected.client, `http://127.0.0.1:${port}`, tallyFile)
        : await runSelfTest(connected.client, frames, tallyFile);

      await stop(passed ? 0 : 1);
    }

    console.log('Up. Ctrl+C (or SIGTERM) stops the Server and removes its directory.');
  } catch (error) {
    console.error(error);
    await stop(1);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OwnerClient = any;

// Acts as the App would: an offerer with an Opus audio track and the `oai-events` channel, through the Server's own API.
async function runSelfTest(
  client: OwnerClient,
  frames: Buffer[],
  tallyFile: string,
): Promise<boolean> {
  const seconds = 30;
  const { sessions } = await client.session.list.query({ archived: false });
  const session = sessions[0];

  if (!session) throw new Error('The seeded Server has no Session');

  const peer = new werift.RTCPeerConnection(peerOptions());
  const microphone = new werift.MediaStreamTrack({ kind: 'audio' });
  const transceiver = peer.addTransceiver(microphone, { direction: 'sendrecv' });
  let received = 0;
  let bytes = 0;

  transceiver.onTrack.subscribe((track) => {
    track.onReceiveRtp.subscribe((packet) => {
      received += 1;
      bytes += packet.payload.length;
    });
  });
  peer.createDataChannel('oai-events');
  await peer.setLocalDescription(await peer.createOffer());
  await gathered(peer);

  const offer = peer.localDescription?.sdp ?? '';
  const phases = new Set<string>();
  let partials = 0;
  let ended: string | undefined;

  const watch = client.conversation.watch.subscribe(undefined, {
    onData: (status: { conversation: { status: string } | null; partials: unknown[]; ended: { reason: string } | null }) => {
      if (status.conversation) phases.add(status.conversation.status);

      if (status.partials.length > 0) partials += 1;

      if (status.ended) ended = status.ended.reason;
    },
    onError: (error: unknown) => console.error('[self-test] watch failed:', error),
  });

  console.log(`[self-test] conversation.start in Session "${session.title}" ...`);

  const { conversationId, answer } = await client.conversation.start.mutate({
    sessionId: session.sessionId,
    offer,
  });

  await peer.setRemoteDescription({ type: 'answer', sdp: answer });

  const stopMicrophone = pace((index) => {
    const frame = frames[index % cycle.personStarts];

    if (frame && peer.connectionState === 'connected')
      microphone.writeRtp(rtpOf(frame, index));
  });

  const windows: number[] = [];
  let peerConnectedAfter: number | undefined;
  const began = Date.now();

  for (let second = 1; second <= seconds; second += 1) {
    await sleep(1000);

    if (peerConnectedAfter === undefined && peer.connectionState === 'connected')
      peerConnectedAfter = Date.now() - began;

    if (second % 5 === 0) {
      windows.push(received - windows.reduce((sum, each) => sum + each, 0));
      console.log(
        `[self-test] ${second} s: peer ${peer.connectionState}, Server call ${[...phases].join(' -> ') || 'none'}, voice packets ${received}`,
      );
    }
  }

  // The Engine writes its tally every 10 s in a self-test; wait for one that covers the whole run.
  await sleep(1500);

  const tally = existsSync(tallyFile)
    ? (JSON.parse(readFileSync(tallyFile, 'utf8')) as { sent: number; received: number; cycles: number })
    : { sent: 0, received: 0, cycles: 0 };

  stopMicrophone();
  await client.conversation.end.mutate({ sessionId: session.sessionId, conversationId });
  await sleep(300);
  watch.unsubscribe();
  await peer.close();

  const expected = (seconds * 1000) / frameMs;

  const checks = {
    'the peer connected': peerConnectedAfter !== undefined,
    'the Server call reached connected': phases.has('connected'),
    'voice audio kept arriving in every 5 s window': windows.every((count) => count > 200),
    'at least 90% of the expected voice packets arrived': received >= expected * 0.9,
    'the Server counted microphone packets': tally.received > expected * 0.5,
    'transcript partials reached the App stream': partials > 0,
    'the call was not ended early': ended === undefined || ended === 'person',
  };

  for (const [name, ok] of Object.entries(checks))
    console.log(`[self-test] ${ok ? 'ok  ' : 'FAIL'} ${name}`);

  const passed = Object.values(checks).every(Boolean);

  console.log(
    `${passed ? 'PASS' : 'FAIL'}: path = Server API (conversation.start/watch/end over the owner's tRPC socket, werift offerer); peer connected after ${peerConnectedAfter ?? '-'} ms; voice RTP packets received ${received}/${expected} (${bytes} Opus bytes; per 5 s: ${windows.join(', ')}); Server tally: sent ${tally.sent}, microphone packets received ${tally.received}, voice turns ${tally.cycles}; status updates with partials ${partials}; ended ${ended ?? 'no'}`,
  );

  return passed;
}

// The same check from headless Chromium: libwebrtc with a fake microphone, the nearest thing to the phone's peer.
async function runBrowserTest(
  client: OwnerClient,
  httpUrl: string,
  tallyFile: string,
): Promise<boolean> {
  const seconds = 30;
  const { chromium } = await load('@playwright/test');
  const { sessions } = await client.session.list.query({ archived: false });
  const session = sessions[0];

  const browser = await chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
    ],
  });

  try {
    const page = await browser.newPage();

    // Any page of the Server will do: loopback is a secure context, which the microphone needs.
    await page.goto(httpUrl).catch(() => {});

    const offer: string = await page.evaluate(`(async () => {
      const peer = new RTCPeerConnection();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      for (const track of stream.getTracks()) peer.addTrack(track, stream);
      peer.createDataChannel('oai-events');
      peer.ontrack = ({ streams: [voice] }) => {
        const audio = new Audio();
        audio.srcObject = voice;
        void audio.play();
        window.soakAudio = audio;
      };
      await peer.setLocalDescription(await peer.createOffer());
      await new Promise((resolve) => {
        const check = () => peer.iceGatheringState === 'complete' && resolve();
        peer.addEventListener('icegatheringstatechange', check);
        setTimeout(resolve, 3000);
        check();
      });
      window.soakPeer = peer;
      return peer.localDescription.sdp;
    })()`);

    console.log(
      `[browser-test] offer: ${offer.match(/^a=candidate:.*$/gm)?.length ?? 0} candidates, ${offer.match(/^m=.*$/gm)?.join(' | ')}`,
    );

    const { conversationId, answer } = await client.conversation.start.mutate({
      sessionId: session.sessionId,
      offer,
    });

    console.log(`[browser-test] answer: ${answer.match(/^(m=|a=rtpmap|a=sendrecv|a=recvonly|a=inactive).*$/gm)?.join(' | ')}`);
    await page.evaluate(
      `window.soakPeer.setRemoteDescription({ type: 'answer', sdp: ${JSON.stringify(answer)} })`,
    );

    const read = (): Promise<{ state: string; received: number; sent: number; energy: number; samples: number; concealed: number }> =>
      page.evaluate(`(async () => {
        const out = { state: window.soakPeer.connectionState, received: 0, sent: 0, energy: 0, samples: 0, concealed: 0 };
        for (const report of (await window.soakPeer.getStats()).values()) {
          if (report.type === 'inbound-rtp' && report.kind === 'audio') {
            out.received = report.packetsReceived;
            out.energy = report.totalAudioEnergy;
            out.samples = report.totalSamplesReceived;
            out.concealed = report.concealedSamples;
          }
          if (report.type === 'outbound-rtp' && report.kind === 'audio') out.sent = report.packetsSent;
        }
        return out;
      })()`);

    const windows: number[] = [];
    let last = await read();
    let connectedAt: number | undefined;

    for (let second = 5; second <= seconds; second += 5) {
      await sleep(5000);

      const now = await read();

      if (now.state === 'connected') connectedAt ??= second;

      windows.push(now.received - last.received);
      console.log(
        `[browser-test] ${second} s: peer ${now.state}, voice packets received ${now.received}, microphone packets sent ${now.sent}, decoded audio energy ${now.energy.toFixed(4)}, concealed ${now.concealed}/${now.samples} samples`,
      );
      last = now;
    }

    await sleep(1500);

    const tally = existsSync(tallyFile)
      ? (JSON.parse(readFileSync(tallyFile, 'utf8')) as { sent: number; received: number; cycles: number })
      : { sent: 0, received: 0, cycles: 0 };

    await client.conversation.end.mutate({ sessionId: session.sessionId, conversationId });

    const checks = {
      'the Chromium peer connected': last.state === 'connected',
      'voice packets kept arriving in every 5 s window': windows.every((count) => count > 200),
      'Chromium decoded sound, not silence': last.energy > 0.01,
      'less than 5% of the samples were concealed': last.concealed < last.samples * 0.05,
      'the Server counted Chromium microphone packets': tally.received > 500,
    };

    for (const [name, ok] of Object.entries(checks))
      console.log(`[browser-test] ${ok ? 'ok  ' : 'FAIL'} ${name}`);

    const passed = Object.values(checks).every(Boolean);

    console.log(
      `${passed ? 'PASS' : 'FAIL'}: path = Server API with a headless Chromium (libwebrtc) offerer; connected by ${connectedAt ?? '-'} s; voice packets ${last.received} (per 5 s: ${windows.join(', ')}); decoded energy ${last.energy.toFixed(4)}; concealed ${last.concealed}/${last.samples}; microphone packets sent ${last.sent}; Server tally: sent ${tally.sent}, microphone packets received ${tally.received}, voice turns ${tally.cycles}`,
    );

    return passed;
  } finally {
    await browser.close();
  }
}

await (process.env.SOAK_ROLE === 'engine' ? runEngine() : runDriver());
