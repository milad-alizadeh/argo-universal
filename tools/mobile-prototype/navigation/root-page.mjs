// What a page in a React Native Screens stack reports as it comes and goes.
export function events(name) {
  const log =
    (kind) =>
    ({ nativeEvent }) => {
      console.error('source page', nativeEvent.target, name, kind);
    };

  return {
    onWillAppear: log('WillAppear'),
    onAppear: log('Appear'),
    onWillDisappear: log('WillDisappear'),
    onDisappear: log('Disappear'),
    onTransitionProgress: ({ nativeEvent: e }) => {
      if (e.progress === 0 || e.progress === 1)
        console.error('source page progress', e.target, e.progress);
    },
  };
}

/*
 * A page straight in the app's root stack, such as Pairing, which holds no section of its own. The
 * stack's screen options are the root layout's.
 */
export function rootPage({ React, header, page }) {
  const route = { key: 'root', name: 'root' };

  return function RootPage({ options }) {
    const declared = React.useRef(new Map()).current;
    const [, redraw] = React.useReducer((count) => count + 1, 0);

    return React.createElement(
      'PhoneStack',
      null,
      React.createElement(
        'PhoneScreen',
        { activityState: 2, ...events(route.name), name: route.name },
        header.page({
          route,
          options,
          declared,
          back: undefined,
          redraw,
          children: React.createElement(page),
        }),
      ),
    );
  };
}
