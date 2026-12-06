import { SizeClass } from '@repo/kit/size-class/size-class';
import {
  useCallback,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import type { SessionBarProps, SessionPanels } from '#features/sessions';
import { useScreenFocused } from '#lib/product/navigation/navigation';
import type { SessionInspectorContent } from './session-inspector-content';
import { SessionWorkbenchSheet } from './session-workbench-sheet';

interface WorkbenchPresentation {
  open: () => void;
  sheet: ReactNode;
}

export function useSessionWorkbench(
  content: SessionInspectorContent,
  panels: SessionPanels,
  bar?: SessionBarProps,
): WorkbenchPresentation {
  const focused = useScreenFocused();
  const [open, setOpen] = useState(false);

  if (open && !focused) setOpen(false);

  const show = useCallback((): void => setOpen(true), []);

  return {
    open: show,
    sheet: compactSheet({
      content,
      bar,
      open: focused && open,
      // A Terminal opens full screen, so the sheet leaves it in view.
      onOpenTerminal: (key) => {
        panels.select(key);
        setOpen(false);
      },
      onOpenChange: setOpen,
    }),
  };
}

const compactSheet = (
  props: ComponentProps<typeof SessionWorkbenchSheet>,
): ReactNode => (
  <SizeClass only="compact">
    <SessionWorkbenchSheet {...props} />
  </SizeClass>
);
