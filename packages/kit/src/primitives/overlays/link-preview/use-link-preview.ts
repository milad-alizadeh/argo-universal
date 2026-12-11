import { useEffect, useState } from 'react';

const tooltipDelayMs = 500;

const closeGraceMs = 150;

export type PreviewState = {
  open: boolean;
  setOpen: (open: boolean) => void;
  enter: () => void;
  leave: () => void;
  clear: () => void;
  close: () => void;
};

export function useLinkPreview(): PreviewState {
  const [open, setOpen] = useState(false);
  const timer = usePreviewTimer(setOpen);

  return { open, setOpen, ...timer };
}

type PreviewTimer = Pick<PreviewState, 'enter' | 'leave' | 'clear' | 'close'>;

function usePreviewTimer(setOpen: PreviewState['setOpen']): PreviewTimer {
  const [timer] = useState(() => new HoverTimer(setOpen));
  useEffect(() => timer.clear, [timer]);

  return timer;
}

class HoverTimer implements PreviewTimer {
  private pending: ReturnType<typeof setTimeout> | null = null;
  public constructor(private readonly setOpen: PreviewState['setOpen']) {}
  public clear = (): void => {
    if (this.pending) clearTimeout(this.pending);
  };
  public enter = (): void => this.schedule(true, tooltipDelayMs);
  public leave = (): void => this.schedule(false, closeGraceMs);
  public close = (): void => {
    this.clear();
    this.setOpen(false);
  };
  private schedule(open: boolean, delay: number): void {
    this.clear();
    this.pending = setTimeout(() => this.setOpen(open), delay);
  }
}
