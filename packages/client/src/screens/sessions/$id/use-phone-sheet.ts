import { NavigationContext } from 'expo-router/react-navigation';
import { use, useCallback, useEffect, useMemo, useState } from 'react';
import type { SessionPanels } from '#features/sessions';
import { useScreenFocused } from '#lib/product/navigation/navigation';

interface PhoneSheet {
  panels: SessionPanels;
  visible: boolean;
}

const visibleWhenFocused = (focused: boolean, allowed: boolean): boolean =>
  focused && allowed;

function useDismissOnBlur(dismiss: () => void): void {
  const navigation = use(NavigationContext);

  useEffect(
    () => navigation?.addListener('blur', dismiss),
    [navigation, dismiss],
  );
}

function useSheetAllowed(focused: boolean): [boolean, () => void] {
  const [state, setState] = useState({ focused, allowed: true });

  const dismiss = useCallback(
    () => setState((current) => ({ ...current, allowed: false })),
    [],
  );

  useDismissOnBlur(dismiss);

  if (state.focused !== focused)
    setState({ focused, allowed: visibleWhenFocused(focused, state.allowed) });

  const show = useCallback(
    () => setState({ focused, allowed: true }),
    [focused],
  );

  return [visibleWhenFocused(focused, state.allowed), show];
}

const reopen =
  (open: (panel: string) => void, show: () => void) =>
  (panel: string): void => {
    show();
    open(panel);
  };

function sheetPanels(
  panels: SessionPanels,
  show: () => void,
  visible: boolean,
): SessionPanels {
  return {
    ...panels,
    select: reopen(panels.select, show),
    toggle: reopen(visible ? panels.toggle : panels.select, show),
    request: reopen(panels.request, show),
  };
}

// A phone sheet is presentation, separate from the Session's remembered Inspector tabs.
export function usePhoneSheet(panels: SessionPanels): PhoneSheet {
  const focused = useScreenFocused();
  const [visible, show] = useSheetAllowed(focused);

  const sheet = useMemo(
    () => sheetPanels(panels, show, visible),
    [panels, show, visible],
  );

  return useMemo(() => ({ visible, panels: sheet }), [visible, sheet]);
}
