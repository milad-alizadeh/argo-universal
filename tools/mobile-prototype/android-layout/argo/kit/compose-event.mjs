import { receiveMeasures } from './measures.mjs';
import { receiveState } from './shared-state.mjs';
import { receiveImeInset, receiveScroll } from './still.mjs';

export function composeEvent(line, mounted, emit) {
  const [, tag, name, body] = /^composeEvent (\d+) on(\w+) (.*)$/.exec(line);

  if (name === 'ImeInset') return receiveImeInset(JSON.parse(body));

  if (name === 'SharedState') return receiveState(JSON.parse(body));

  if (name === 'Measures') return receiveMeasures(JSON.parse(body));

  // React drops an event whose view is gone: an earlier event of the same batch removed it, or
  // the JS committed again while Android was still drawing the frame the event came from.
  if (!mounted.has(Number(tag))) {
    if (!/^(Touch|Layout(Content)?$)/.test(name))
      console.error('source dropped event', name, tag);

    return;
  }

  const payload = JSON.parse(body);

  if (name === 'Scroll') receiveScroll(Number(tag), payload);

  emit(Number(tag), 'top' + name, payload);
}
