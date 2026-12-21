const enabled = process.env.PROBE_PHASES === '1' && process.env.ARENA_LAYOUT;

let start, previous;

export function phase(key, bytes = 0) {
  if (!enabled) return;
  const now = performance.now();

  if (key.startsWith('receive-')) start = now;
  console.error(
    'timing pipeline',
    key,
    Math.round((now - (start ?? now)) * 1000),
    Math.round((now - (previous ?? now)) * 1000),
    bytes,
  );
  previous = now;
}
