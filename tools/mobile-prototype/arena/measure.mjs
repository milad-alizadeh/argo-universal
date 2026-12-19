const pending = new Map();

let request = 0;

export function measure(tag, callback) {
  pending.set(++request, { tag, callback });
  process.stdout.write('measure\t' + request + '\t' + tag + '\nend\n');
}

export function measured(line) {
  const [, id, ...args] = line.split(' ').map(Number);
  const entry = pending.get(id);

  if (!entry || args.length !== 6 || !args.every(Number.isFinite))
    throw new Error('Invalid layout measurement');
  pending.delete(id);
  console.error('source native measure', ...args);
  entry.callback(...args);
  entry.after?.();
}

export function measureOnGrant(tag, grant, after) {
  const before = request;
  grant();
  const entry = pending.get(request);

  if (request === before || entry?.tag !== tag)
    throw new Error('Missing responder measurement');
  entry.after = after;
}
