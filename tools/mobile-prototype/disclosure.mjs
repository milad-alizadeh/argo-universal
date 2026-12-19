// Compact Settings only. No sidebar, rich marks, status dots or wide layout.
export function disclosure({ React, bindings, load, client }) {
  const kit = client + '/../../kit/src/primitives/';
  const symbols = client + '/../../contracts/src/kit-symbols/';

  for (const name of [
    'file',
    'format',
    'git',
    'list-view',
    'media',
    'settings',
    'status',
    'subagent',
    'time',
  ])
    bindings['#kit-symbols/' + name + '-symbols'] = load(
      symbols + name + '-symbols',
    );
  const icons = load(symbols + 'index');
  bindings['@repo/contracts/kit-symbols'] = icons;

  // Compose mode runs the kit's Android rows as written; these are the iOS ones.
  if (process.env.PROBE_COMPOSE !== '1')
    installRows({ React, bindings, load, kit, icons });

  for (const key of [
    '#kit/list-place',
    '#primitives/content/icon',
    '#primitives/lists/list',
    '#primitives/lists/list-item',
    '../list-detail/sidebar-rows',
    './settings-sidebar-choices',
    '#primitives/content/link',
  ])
    bindings[key] ??= {};
  bindings['#kit/use-wide/use-wide'] = { useWide: () => false };
  bindings['#kit/use-size-class/use-size-class-value'] = {
    useSizeClassValue: (classes) => classes.compact,
  };
  bindings['@repo/kit/primitives/scaffolds/settings-layout'] = load(
    kit + 'scaffolds/settings-layout/settings-pages',
  );
}

const passthrough = (value) => value;

function modifiers(bindings) {
  const ui = '@expo/ui/swift-ui';
  Object.assign(bindings[ui + '/modifiers'], {
    font: passthrough,
    foregroundStyle: passthrough,
    contentShape: passthrough,
    shapes: { rectangle: () => ({}) },
    layoutPriority: passthrough,
    padding: passthrough,
    buttonStyle: passthrough,
    accessibilityLabel: (label) => ({ accessibilityLabel: label }),
  });
  Object.assign(bindings[ui], {
    HStack: 'RowStack',
    Image: 'RowImage',
    Spacer: 'RowSpacer',
  });
}

function installRows({ React, bindings, load, kit, icons }) {
  modifiers(bindings);
  bindings['#primitives/content/native-text'] = { NativeText: 'RowValue' };
  const { RowTitle } = bindings['#primitives/fields/field-row'];
  bindings['#primitives/fields/field-row'].RowTitle = (props) =>
    props.subtitleLines === 1
      ? React.createElement('RowLabel', {
          title: props.title,
          symbol: icons.iconSymbols[props.leading]?.sf,
        })
      : React.createElement(RowTitle, props);
  bindings['../field-row/field-status-dot.ios'] = {};
  bindings['./field-link-mark'] = {};
  const fields = bindings['@repo/kit/primitives/fields/field-group'];
  bindings['#primitives/fields/field-group'] = fields;
  fields.FieldGroup.Link = load(
    kit + 'fields/field-link/field-link.ios',
  ).FieldLink;
}

function childSlots(children) {
  const [stack] = children;

  if (children.length !== 1 || stack.type !== 'RowStack')
    throw new Error('Unsupported Expo Button');
  const [label, spacer, ...tail] = stack.children;
  const image = tail.pop();

  if (
    label.type !== 'RowLabel' ||
    spacer.type !== 'RowSpacer' ||
    image.type !== 'RowImage' ||
    tail.length > 1 ||
    tail.some((v) => v.type !== 'RowValue')
  )
    throw new Error('Unsupported disclosure structure');
  const { title, symbol } = label.props;
  const value = tail[0]?.children[0].text;

  return { title, symbol, value, disclosure: image.props.systemName };
}

export function buttonRow(p, children, actions) {
  const slots = childSlots(children);
  slots.accessibilityLabel = p.modifiers.find(
    (modifier) => modifier?.accessibilityLabel,
  )?.accessibilityLabel;
  const { title, value } = slots;
  const enabled = title === 'Composer' && !p.modifiers.some((m) => m?.disabled);
  const action = enabled ? actions.push(p.onButtonPress) - 1 : -1;

  return [
    'button',
    action,
    value ? title + ' · ' + value : title,
    'disclosure',
    JSON.stringify(slots),
  ];
}
