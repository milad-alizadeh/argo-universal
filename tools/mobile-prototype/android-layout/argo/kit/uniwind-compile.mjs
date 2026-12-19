/*
 * Prints Uniwind's native stylesheet for one platform, as its Metro transformer builds it.
 * The transformer keeps its compiler private, so this loader exports it. The package is untouched.
 */
import fs from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [app, platform] = process.argv.slice(2);

const require = createRequire(path.join(app, 'package.json'));

const transformer = path.join(
  path.dirname(require.resolve('uniwind/package.json')),
  'dist/metro/transformer.cjs',
);

const address = pathToFileURL(transformer).href;

registerHooks({
  load(specifier, context, next) {
    const result = next(specifier, context);

    if (specifier !== address) return result;

    return {
      ...result,
      source:
        fs.readFileSync(transformer, 'utf8') +
        '\nexports.compileCSS = compileCSS;' +
        '\nexports.UniwindBundlerConfig = config.UniwindBundlerConfig;',
    };
  },
});

const { compileCSS, UniwindBundlerConfig } = require(transformer);

// Uniwind reads the entry file relative to Metro's working directory.
process.chdir(app);

const config = UniwindBundlerConfig.fromMetroConfig(
  { cssEntryFile: './global.css', isExpoProject: true },
  platform,
);

const code = await compileCSS(config, () => {});

process.stdout.write(JSON.stringify({ code, themes: config.themes }));
