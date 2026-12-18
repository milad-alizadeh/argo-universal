// An Expo view's event onName reaches React as the direct event topName.
function withExpoEvents(fixed) {
  return new Proxy(fixed, {
    get(target, name) {
      if (typeof name !== 'string' || name in target || !name.startsWith('top'))
        return target[name];

      return { registrationName: 'on' + name.slice(3) };
    },
  });
}

// React's event names, as a view config registers them: bubbling ones, then direct ones.
export const customBubblingEventTypes = Object.fromEntries(
  ['Click', 'TouchStart', 'TouchMove', 'TouchEnd', 'TouchCancel'].map(
    (name) => [
      'top' + name,
      {
        phasedRegistrationNames: {
          bubbled: 'on' + name,
          captured: 'on' + name + 'Capture',
        },
      },
    ],
  ),
);

export const customDirectEventTypes = withExpoEvents({
  topRequestClose: { registrationName: 'onRequestClose' },
  topAccessibilityEscape: { registrationName: 'onAccessibilityEscape' },
  topLayout: { registrationName: 'onLayout' },
  topTextChange: { registrationName: 'onTextChange' },
  topFocusChange: { registrationName: 'onFocusChange' },
  topFocus: { registrationName: 'onFocus' },
  topBlur: { registrationName: 'onBlur' },
  topChange: { registrationName: 'onChange' },
  topButtonPress: { registrationName: 'onButtonPress' },
  topSelectionChange: { registrationName: 'onSelectionChange' },
  topIsOnChange: { registrationName: 'onIsOnChange' },
  topRowChange: { registrationName: 'onRowChange' },
});
