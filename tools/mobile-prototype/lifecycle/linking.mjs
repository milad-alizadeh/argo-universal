const getInitialURL = async () => process.env.PROBE_INITIAL_URL || null;

export function linkingModules(android, emitter) {
  return new Map(
    Object.entries({
      NativeEventEmitter: emitter,
      Platform: { OS: android ? 'android' : 'ios' },
      NativeIntentAndroid: android ? { getInitialURL } : null,
      NativeLinkingManager: android
        ? null
        : {
            getInitialURL,
            addListener(name) {
              if (name !== 'url') throw new Error('unknown link event');
            },
            removeListeners() {},
          },
      invariant(ok, message) {
        if (!ok) throw new Error(message);
      },
      nullthrows(value) {
        if (value == null) throw new Error('missing linking module');

        return value;
      },
    }),
  );
}
