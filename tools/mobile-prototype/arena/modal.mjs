import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);

export function androidModal(React, rn) {
  function Host({ children, style, ...props }) {
    return React.createElement(
      'View',
      { ...props, testID: 'modal', style: [style, rn.StyleSheet.absoluteFill] },
      children,
    );
  }

  const modules = {
    react: React,
    NativeEventEmitter: null,
    NativeModalManager: null,
    RCTModalHostViewNativeComponent: Host,
    'virtualized-lists': {
      VirtualizedListContextResetter: ({ children }) => children,
    },
    ScrollView: { default: { Context: React.createContext(null) } },
    View: { default: 'View' },
    AppContainer: { default: null },
    I18nManager: { default: { getConstants: () => ({ isRTL: false }) } },
    RootTag: { RootTagContext: React.createContext(1) },
    StyleSheet: { default: rn.StyleSheet },
    Platform: { default: { OS: 'android' } },
  };

  const exports = {};
  load('./.local/lifecycle/Modal.cjs')((id) => {
    const key = id.split('/').at(-1);

    if (!Object.hasOwn(modules, key))
      throw new Error('Unsupported Modal dependency ' + id);

    return modules[key];
  }, exports);
  console.error('source Modal.js Android');

  return exports.default;
}

export function closeRequest(line, mounted, emit) {
  const [, surface, raw] = line.split(' ');
  const tag = Number(raw);
  const props = mounted.get(tag)?.props;

  if (surface !== '1' || props?.testID !== 'modal' || props.visible !== true)
    throw new Error('Invalid modal target');
  const listener = typeof props.onRequestClose === 'function';
  emit(tag, 'topRequestClose', {});
  process.stdout.write(
    'modalClose\t' + tag + '\t' + Number(listener) + '\nend\n',
  );
}
