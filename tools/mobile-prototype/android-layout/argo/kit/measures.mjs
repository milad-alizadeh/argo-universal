import { command } from './commands.mjs';

// Where Android has each view it was asked about: [x, y, width, height, pageX, pageY] in dp.
const measures = new Map();

// Who waits for a view's frame, by its React tag.
const waiting = new Map();

export function receiveMeasures(sent) {
  for (const [tag, ...measure] of sent) {
    measures.set(tag, measure);
    const callbacks = waiting.get(tag) ?? [];

    waiting.delete(tag);

    for (const callback of callbacks) callback(...measure);
  }
}

/** A commit may move any view, so a later measure asks Android again. */
export function expireMeasures() {
  measures.clear();
}

/*
 * A host instance's measure(). A touch brings the frames of the views under it, so Pressability is
 * answered at once. Any other measure waits for Android to lay out what was just committed: on a
 * device React's shadow tree answers within the call. A Text inside a Text measures as zeros, as
 * on a device.
 */
export function measurer(instance, show) {
  const ask = command('measure', show);

  return (callback) => {
    const { tag, type } = instance;
    const own = type === 'RCTVirtualText' ? [0, 0, 0, 0, 0, 0] : null;
    const measure = measures.get(tag) ?? own;

    if (measure) {
      console.error('source view measure', tag, ...measure);

      return callback(...measure);
    }

    const callbacks = waiting.get(tag);

    if (callbacks) return callbacks.push(callback);
    waiting.set(tag, [callback]);
    ask({ tag });
  };
}
