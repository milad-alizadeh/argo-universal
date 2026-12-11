import { createContext, useContext, type ReactNode } from 'react';

const InCentredOverlay = createContext(false);

export const centredModalContentAttribute = 'data-centred-modal';

export const CentredModalPortalContainer = createContext<HTMLElement | null>(
  null,
);

// Inside a centred dialog or sheet, controls keep the wide layout even on a medium window.
export function CentredOverlayScope(props: { children: ReactNode }): ReactNode {
  return (
    <InCentredOverlay.Provider value>
      {props.children}
    </InCentredOverlay.Provider>
  );
}

export function useInCentredOverlay(): boolean {
  return useContext(InCentredOverlay);
}
