import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);

const pending = new WeakSet();

function dispatchRange(line, selection, { emit, tag }) {
  if (!/(?:^textEdit |\|)topChange /.test(line)) pending.add(selection);
  emit(tag, 'topSelectionChange', { selection });
}

export function useAndroidEvents(React, props, native) {
  const [recent, setRecent] = React.useState(0);
  const [, setText] = React.useState('');
  const [selection, setSelection] = React.useState(null);

  React.useLayoutEffect(() => {
    if (selection && pending.delete(selection.selection))
      process.stdout.write('rangeReady\nend\n');
  }, [selection]);

  const handlers = load('../arena/.local/lifecycle/TextHandlers.cjs')(
    props,
    native,
    setText,
    (count) => {
      if (count <= recent) throw new Error('Stale change');
      setRecent(count);
      console.error('source TextInput.js change', count);
    },
    (event) => {
      setSelection(event);

      console.error(
        'source TextInput.js selection',
        event.selection.start,
        event.selection.end,
      );
    },
    recent,
  );

  return { ...handlers, mostRecentEventCount: recent };
}

export function deliverText(line, mounted, emit) {
  for (const item of line.slice(9).split('|')) {
    const [name, raw, start, end, count, token] = item.split(' ');
    const tag = Number(raw);
    const node = mounted.get(tag);

    if (node?.type !== 'Address' || !node.props.editable)
      throw new Error('Detached editor');
    const selection = { start: Number(start), end: Number(end) };

    if (name === 'topChange') {
      const text = Buffer.from(token.slice(1), 'base64').toString('utf8');
      emit(tag, name, { text, selection, eventCount: Number(count) });
    } else if (name === 'topSelectionChange') {
      dispatchRange(line, selection, { emit, tag });
    } else throw new Error('Unknown text event');
  }
}
