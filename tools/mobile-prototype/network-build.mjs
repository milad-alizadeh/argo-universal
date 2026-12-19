import { createRequire } from 'node:module';
import path from 'node:path';

const load = createRequire(import.meta.url);

const build = load(
  '../../node_modules/.pnpm/esbuild@0.28.2/node_modules/esbuild',
).build;

const client = '../../packages/client/src/features/connection/api';

const options = {
  platform: 'node',
  bundle: true,
  format: 'cjs',
  target: 'node24',
};

await build({
  ...options,
  entryPoints: ['../../e2e/owner.ts'],
  outfile: '.local/owner.cjs',
});

await build({
  ...options,
  stdin: {
    contents: `
export * as contracts from '@repo/contracts';
export {currentPluginSurface} from '@repo/contracts/plugins/kit';
export {requestServerKey} from './request-server-key';
export {pairWithServer} from './pair-with-server';
export {openConnection} from './open-connection';
export {signalAppForeground} from '../stores/app-foreground';
export {createChannelTransport} from './channel/channel-transport';
export {webSocketCarrierWith} from './channel/web-socket-carrier';
export {keypairFromPrivateKey} from './channel/x25519';
export {channelServerUrl,createTRPCClient} from './trpc/create-trpc-client';
export {createTRPCOptionsProxy} from '@trpc/tanstack-react-query';
export {appChannelPlatform} from './channel/channel-platform';
`,
    resolveDir: path.resolve(client),
  },
  plugins: [
    {
      name: 'platform',
      setup(api) {
        api.onResolve({ filter: /\/plugin-platform$/ }, () => ({
          path: path.resolve(client, 'trpc/plugin-platform.native.ts'),
        }));
        api.onResolve({ filter: /^react-native$/ }, () => ({
          path: 'ios',
          namespace: 'compat',
        }));
        api.onLoad({ filter: /.*/, namespace: 'compat' }, () => ({
          contents: "export const Platform={OS:'ios'};",
        }));
        api.onResolve({ filter: /\/channel-platform$/ }, () => ({
          path: 'platform',
          namespace: 'host',
        }));
        api.onLoad({ filter: /.*/, namespace: 'host' }, () => ({
          contents: 'export const appChannelPlatform={};',
        }));
      },
    },
  ],
  outfile: '.local/network.cjs',
});
