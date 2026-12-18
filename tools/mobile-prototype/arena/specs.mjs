import fs from 'node:fs';
import path from 'node:path';

/*
 * Register declarations independently of native view mounting. Asking for a
 * view manager or dispatching a native command still requires implementation.
 */
export function screenSpecs(root, req) {
  const { TypeScriptParser } = req(
    '@react-native/codegen/lib/parsers/typescript/parser',
  );

  return declarations(root, new TypeScriptParser());
}

function declarations(root, parser) {
  const src = path.join(root, 'node_modules/react-native-screens/src/fabric');
  const specs = new Map();

  for (const file of fs.readdirSync(src, { recursive: true })) {
    if (!file.endsWith('NativeComponent.ts')) continue;

    const schema = parser.parseString(
      fs.readFileSync(path.join(src, file), 'utf8'),
    );

    for (const { components } of Object.values(schema.modules)) {
      for (const [name, spec] of Object.entries(components))
        specs.set(name, spec);
    }
  }

  console.error('source Codegen screens', specs.size);

  return specs;
}

export function commands({ supportedCommands }) {
  return Object.fromEntries(
    supportedCommands.map((name) => [
      name,
      () => {
        throw new Error('Unsupported screen command ' + name);
      },
    ]),
  );
}
