import fs from 'node:fs';
import path from 'node:path';

// Metro's platform choice for an Android phone.
const suffixes = ['.android', '.native', ''].flatMap((platform) =>
  ['.tsx', '.ts'].map((extension) => platform + extension),
);

export function platformFile(base) {
  for (const stem of [base, base + '/index'])
    for (const suffix of suffixes)
      if (fs.existsSync(stem + suffix)) return stem + suffix;

  return fs.existsSync(base) && fs.statSync(base).isFile() ? base : null;
}

// The import maps of the kit and contracts packages, and Expo UI's exports.
export function resolver({ kit, expoUi, contracts, exported }) {
  const prefixes = [
    ['#primitives/', (rest) => kit + '/primitives/' + rest + '/index'],
    ['#kit/', (rest) => kit + '/' + rest],
    ['#kit-symbols/', (rest) => contracts + '/kit-symbols/' + rest],
    ['@expo/ui/', (rest) => expoUi + '/' + rest],
    ['@repo/contracts/', contract],
  ];

  const exact = {
    '#pushed-screen': kit + '/pushed-screen/index',
    '#story-stack': kit + '/story-stack/index',
    '@expo/ui': expoUi + '/universal/index',
  };

  function contract(rest) {
    const target = exported['./' + rest];

    return typeof target === 'string'
      ? path.join(contracts, '..', target.replace(/\.ts$/, ''))
      : null;
  }

  return function resolve(id, parent) {
    if (id.startsWith('.')) return path.resolve(path.dirname(parent), id);

    if (Object.hasOwn(exact, id)) return exact[id];
    const found = prefixes.find(([prefix]) => id.startsWith(prefix));

    return found ? found[1](id.slice(found[0].length)) : null;
  };
}
