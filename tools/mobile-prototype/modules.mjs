const noop = () => {};

export const nativeBindings = {
  '../ExpoUIModule': { ExpoUIModule: {} },
  '@expo/ui/jetpack-compose/modifiers': {
    defaultMinSize: (size) => size,
    fillMaxWidth: noop,
    width: noop,
    IntrinsicSize: { Max: 'max' },
    weight: noop,
    toggleable: (value, handler, options) => ({ value, handler, ...options }),
  },
  '@expo/ui/swift-ui/modifiers': {
    pickerStyle: (style) => ({ style }),
    tag: (tag) => ({ tag }),
    disabled: (disabled) => ({ disabled }),
  },
  expo: {
    requireNativeView(module, name) {
      if (module === 'ExpoUI' && name === 'Button') return 'ExpoButton';

      if (module === 'ExpoUI' && name === 'SlotView') return 'ExpoSlot';

      if (module === 'ExpoUI' && name === 'TextFieldView') return 'Address';

      if (module === 'ExpoUI' && name === 'PickerView') return 'ExpoPicker';

      if (module === 'ExpoUI' && name === 'TextView') return 'ExpoText';

      if (module === 'ExpoUI' && name === 'SwitchView') return 'ComposeSwitch';

      if (module === 'ExpoUI' && name === 'ToggleView') return 'Switch';
      throw new Error('unsupported native view ' + name);
    },
  },
};

export function settingsFor(React) {
  return {
    useSuggestionModels() {
      const [choice, set] = React.useState({ type: 'session' });

      return {
        agents: [
          {
            id: 'local',
            name: 'Local Agent',
            models: [{ value: 'small', name: 'Small' }],
            choice,
          },
        ],
        choose: (_, c) => set(c),
      };
    },
    useAutoCompact() {
      const [setting, choose] = React.useState({ tokens: null });

      return { setting, choose };
    },
  };
}

export function rowFor(React) {
  return function Row(props) {
    const action = props.modifiers.find((m) => m?.role === 'switch');

    if (!action) throw new Error('Missing row action');

    return React.createElement('ComposeRow', {
      ...props,
      onRowChange(event) {
        if (action.value === event.nativeEvent.value)
          throw new Error('unchanged switch');
        action.handler();
      },
    });
  };
}

export const clientBindings = ({
  React,
  load,
  create,
  Query,
  query,
  pass,
  composer,
}) => ({
  NativeSidebarListPlace: React.createContext(false),
  get AddServerScreen() {
    return load('AddServerScreen').AddServerScreen;
  },
  get ComposerDetailScreen() {
    return load('ComposerDetailScreen').ComposerDetailScreen;
  },
  AppProviders: ({ children }) =>
    create(Query.QueryClientProvider, { client: query }, children),
  AppServerListeners: noop,
  isChartPreviewDocument: () => false,
  PortalProvider: pass,
  NavigationProvider: pass,
  DeviceNotificationsContext: React.createContext(null),
  SessionBadge: noop,
  SymbolImagesProvider: pass,
  Toaster: noop,
  useRestoredThemeChoice: () => true,
  useTextSizeKeys: noop,
  useShowsServer: () => composer,
});

export function fail(error) {
  console.error(error);
  process.exit(1);
}

// React's root options: any error stops the run.
export const stopOnError = {
  onUncaughtError: fail,
  onCaughtError: fail,
  onRecoverableError: fail,
};
