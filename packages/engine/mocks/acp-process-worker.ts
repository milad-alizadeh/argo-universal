import { writeFileSync } from 'node:fs';

const termMarker = process.argv[2];

if (termMarker) {
  process.on('SIGTERM', () => writeFileSync(termMarker, 'SIGTERM'));
  setInterval(() => {}, 1000);
}

process.send?.({ ready: true });
