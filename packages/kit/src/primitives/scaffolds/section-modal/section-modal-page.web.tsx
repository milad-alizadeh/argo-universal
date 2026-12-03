import { useCallback, useState, type ReactElement } from 'react';
import { createPortal } from 'react-dom';
import {
  centredModalContentAttribute,
  CentredModalPortalContainer,
} from '#primitives/overlays/centred-overlay';
import { SectionModal } from './section-modal';
import type { SectionModalPageProps } from './section-modal-page';

function pageHost(): HTMLDivElement {
  const host = document.createElement('div');
  host.style.cssText =
    'display:flex;flex:1;flex-direction:column;min-height:0;min-width:0';

  return host;
}

/*
 * Move the host, keeping the portal target and the drawer route's React tree stable. Give the route's
 * popovers the modal's content as their portal container so its scroll lock includes them.
 */
export function SectionModalPage({
  children,
  modal,
  renderPage,
}: SectionModalPageProps): ReactElement {
  const [host] = useState(() =>
    typeof document === 'undefined' ? null : pageHost(),
  );

  const [container, setContainer] = useState<HTMLElement | null>(null);

  const placeHost = useCallback(
    (slot: HTMLDivElement | null): void => {
      if (!slot || !host) return;

      slot.append(host);
      setContainer(
        slot.closest<HTMLElement>(`[${centredModalContentAttribute}]`),
      );
    },
    [host],
  );

  const place = (
    <div ref={placeHost} style={{ display: 'flex', flex: 1, minHeight: 0 }} />
  );

  return (
    <>
      {modal ? (
        <SectionModal {...modal}>{place}</SectionModal>
      ) : (
        renderPage(place)
      )}
      {host &&
        createPortal(
          <CentredModalPortalContainer value={container}>
            {children}
          </CentredModalPortalContainer>,
          host,
        )}
    </>
  );
}
