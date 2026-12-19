import { readFileSync } from 'node:fs';
// Only this Metro process sees the fixture. No source or generated project rewrite.
import { createRequire, registerHooks } from 'node:module';

const config = new URL(
  '../../apps/universal-app/metro.config.js',
  import.meta.url,
);

const fixture = new URL('../mobile-prototype/glass.mjs', import.meta.url);

function configure(config, file, root) {
  console.log('Glass fixture resolver installed');
  const resolve = config.resolver.resolveRequest;
  config.cacheVersion += '-band-probe-app-root-v2';
  config.resolver.resolveRequest = (context, name, platform) => {
    if (platform === 'ios' && name.endsWith('/scan-code-view')) {
      console.log('Serving glass fixture');

      return { type: 'sourceFile', filePath: file };
    }

    if (context.originModulePath === file) {
      if (name === '@probe/band')
        return {
          type: 'sourceFile',
          filePath:
            root +
            '/../../packages/client/src/features/frame/scaffold/band-capsule.tsx',
        };

      return resolve(
        { ...context, originModulePath: root + '/index.js' },
        name,
        platform,
      );
    }

    const result = resolve(context, name, platform);

    if (
      platform === 'ios' &&
      result?.filePath?.endsWith('/servers/add/scan-code-view.tsx')
    )
      return { type: 'sourceFile', filePath: file };

    return result;
  };
}

registerHooks({
  load(url, context, next) {
    if (url !== config.href) return next(url, context);

    const source =
      readFileSync(config, 'utf8') +
      '\n;(' +
      configure.toString() +
      ')(module.exports,' +
      JSON.stringify(fixture.pathname) +
      ',__dirname);';

    return { shortCircuit: true, format: 'commonjs', source };
  },
});

// Keep the preload out of workers. Uniwind resolves global.css from the app root.
const cli = new URL(
  '../../apps/universal-app/node_modules/expo/bin/cli',
  import.meta.url,
);

process.argv[1] = cli.pathname;

createRequire(import.meta.url)(cli.pathname);
