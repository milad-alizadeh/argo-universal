import { registerCode, codeFocus } from './ownership.mjs';

// Argo's CodeField mounts one transparent numeric TextInput above its boxes.
export const codeInput =
  (create) =>
  ({ onChangeText, ...props }) => {
    if (
      props.autoComplete !== 'one-time-code' ||
      props.keyboardType !== 'number-pad'
    )
      throw new Error('Unsupported TextInput');

    return create('Code', {
      ...props,
      ref: registerCode,
      onChange: (event) => onChangeText(event.nativeEvent.text),
    });
  };

export function connectCode(node, props, emit) {
  props.onFocus = () => emit(node.tag, 'topFocus', {});
  props.onBlur = () => emit(node.tag, 'topBlur', {});
  props.onChange = (text) => emit(node.tag, 'topChange', { text });
}

export function codeEvent(line, input) {
  if (!input) return false;

  if (line === 'focusCode' || line === 'blurCode')
    codeFocus(line === 'focusCode');

  if (line === 'focusCode') input.onFocus();
  else if (line === 'blurCode') input.onBlur();
  else if (line.startsWith('code ') && input.editable)
    input.onChange(line.slice(5));
  else return false;

  return true;
}

export function codeRow(children) {
  const groups = children[0].children.map((group) => group.children);
  const boxes = groups.flat();
  const input = children[1].props;

  const cursor = boxes.findIndex((box) =>
    box.props.className.includes('border-focus'),
  );

  const contents = boxes
    .map((box) => box.children[0].children[0]?.text ?? '')
    .join('');

  if (
    contents !== input.value ||
    !input.autoFocus ||
    groups.length !== 2 ||
    !boxes.length
  )
    throw new Error('Unsupported CodeField tree');

  return [
    'code',
    boxes.length,
    groups[0].length,
    contents,
    cursor,
    input.editable ? 'enabled' : 'disabled',
    input.accessibilityLabel,
  ];
}
