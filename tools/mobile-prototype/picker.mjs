import { addressBinding } from './input/address.mjs';

// iOS single-value menu path. Only the plain RowTitle label is supported.
function pickerBindings({ load, create, workspace, expoUi, bindings }) {
  bindings['@expo/ui/swift-ui'] = swiftControls();
  bindings['#primitives/fields/field-row'] = { RowTitle };

  return pickerComponent();

  function swiftControls() {
    return Object.assign(
      {},
      ...['Toggle', 'Picker', 'Text', 'Button'].map((name) =>
        load(expoUi + '/swift-ui/' + name + '/index.tsx'),
      ),
    );
  }

  function RowTitle(props) {
    if (props.leading === 'appearance' && process.env.PROBE_APPEARANCE)
      return create(swiftControls().Text, null, props.title);

    if (props.leading || props.subtitle)
      throw new Error('Only plain title slots supported');

    return create(swiftControls().Text, null, props.title);
  }

  function pickerComponent() {
    const folder =
      workspace + '/packages/kit/src/primitives/fields/field-picker/';

    const { MenuPicker } = load(folder + 'field-picker-menu.ios');
    const { narrowed } = load(folder + 'field-picker-model');
    const { pickerKind } = load(folder + 'field-picker-kind');

    return function Menu(props) {
      const model = narrowed(props);

      if (
        model.multiple ||
        pickerKind({ ...model, menuHoldsMultiple: true }) !== 'menu'
      )
        throw new Error('Unsupported picker presentation');

      return create(MenuPicker, model);
    };
  }
}

export function fieldGroupBindings({
  load,
  create,
  workspace,
  expoUi,
  bindings,
  pass,
}) {
  // Compose mode binds the kit's own Android FieldGroup (android-layout/argo).
  if (process.env.PROBE_COMPOSE === '1') return;

  const nativePicker = process.env.PAIR_RUN
    ? pickerBindings({ load, create, workspace, expoUi, bindings })
    : 'Picker';

  bindings['@repo/kit/primitives/fields/field-group'] = {
    FieldGroup: Object.assign(pass, {
      Section: ({ footer, children }) =>
        create('Section', { footer }, children),
      Toggle: load('FieldToggle').FieldToggle,
      Picker: nativePicker,
      TextField: addressBinding({ bindings, load, workspace, expoUi }),
    }),
  };
}

// A native picker's choices by tag, and the one that is selected.
export function pickerOptions(content, selection, title) {
  const options = content.children.map(({ props }) => ({
    tag: props.modifiers[0].tag,
    label: props.text,
  }));

  const selected = options.find((option) => option.tag === selection);

  if (
    !selected ||
    !title ||
    new Set(options.map((option) => option.tag)).size !== options.length
  )
    throw new Error('Invalid picker tags');

  return { options, selected };
}
