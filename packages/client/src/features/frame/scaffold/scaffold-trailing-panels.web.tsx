import { glassMaterialClass } from '@repo/kit/primitives/content/liquid-glass';
import { cn } from '@repo/kit/utils';
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
  useRef,
} from 'react';
import { bandWorkbench } from '#lib/product/window-band';
import { useStableContentWidth } from '../components/frame-pane/stable-content-width';
import { useTrailingPanelMotion } from '../hooks/use-trailing-panel-motion.web';
import type { PaneSpan } from '../utils/pane-shift';
import { trailingPill } from './band-geometry';
import { bandGeometryInput } from './band-input';
import type { TrailingPanelsProps } from './scaffold-trailing-panels';
import { ScaffoldWorkbench } from './scaffold-workbench';
import type { ScaffoldLayout } from './use-scaffold-layout';

function panelStyle({ offset, width }: PaneSpan): CSSProperties {
  return {
    pointerEvents: 'none',
    left: offset,
    width,
    visibility: width > 0 ? 'visible' : 'hidden',
  };
}

interface InspectorPanelProps {
  layout: ScaffoldLayout;
  panelRef: Ref<HTMLDivElement>;
  bodyRef: Ref<HTMLDivElement>;
  children: ReactNode;
}

function InspectorPanel({
  layout,
  panelRef,
  bodyRef,
  children,
}: InspectorPanelProps): ReactElement {
  const { inspector, measures } = layout;
  const width = useStableContentWidth(inspector.width);

  return (
    <div
      ref={panelRef}
      className="pointer-events-none absolute flex flex-col"
      style={{
        ...panelStyle(inspector),
        top: -measures.titleBarHeight,
        bottom: measures.inset,
      }}
    >
      <div
        data-testid="inspector-glass"
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 rounded-2xl',
          glassMaterialClass,
        )}
      />
      <div
        data-testid="desktop-inspector"
        aria-hidden={!inspector.open}
        inert={!inspector.open}
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl',
          inspector.open && 'pointer-events-auto',
        )}
      >
        <div
          ref={bodyRef}
          data-testid="desktop-inspector-content"
          style={{
            opacity: Number(inspector.open),
            width,
          }}
          className="flex min-h-0 flex-1 flex-col"
        >
          {children}
        </div>
      </div>
    </div>
  );
}

interface CapsuleProps extends Omit<TrailingPanelsProps, 'children'> {
  capsuleRef: Ref<HTMLDivElement>;
}

function InspectorCapsule({
  capsuleRef,
  ...parts
}: CapsuleProps): ReactElement | null {
  const { inspector, panesTop, safeTop } = parts.layout;
  const box = trailingPill(bandGeometryInput(parts));

  if (!box) return null;

  return (
    <div
      ref={capsuleRef}
      aria-hidden
      className={cn(
        'pointer-events-none absolute rounded-full',
        glassMaterialClass,
      )}
      style={{
        pointerEvents: 'none',
        left: box.x,
        top: box.y - safeTop - panesTop,
        width: box.width,
        height: box.height,
        opacity: Number(!inspector.open),
      }}
    />
  );
}

function workbenchSpan({ workbench, inspector }: ScaffoldLayout): PaneSpan {
  // A hidden Workbench collapses at the Inspector's leading edge, even while the Inspector is closed.
  return workbench.width > 0
    ? workbench
    : { offset: inspector.offset, width: 0 };
}

const panelMotion = (
  layout: ScaffoldLayout,
): Parameters<typeof useTrailingPanelMotion>[1] => ({
  ...layout.motion,
  windowWidth: layout.width,
  layout: { inspector: layout.inspector, workbench: workbenchSpan(layout) },
});

export function ScaffoldTrailingPanels({
  children,
  ...parts
}: TrailingPanelsProps): ReactElement {
  const motion = panelMotion(parts.layout);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const workbenchRef = useRef<HTMLDivElement>(null);
  const capsuleRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const cardContent = useRef<HTMLElement>(null);

  useTrailingPanelMotion(
    {
      inspector: inspectorRef,
      workbench: workbenchRef,
      capsule: capsuleRef,
      inspectorContent: bodyRef,
      cardContent,
    },
    motion,
  );

  // Both endpoints keep the Workbench to the left of the Inspector, so interpolating together keeps the panels apart.
  return (
    <>
      <div
        ref={workbenchRef}
        data-testid={
          bandWorkbench(parts.scaffold.band) ? 'desktop-workbench' : undefined
        }
        className="pointer-events-none absolute bottom-frame-inset top-0 flex flex-col"
        style={panelStyle(motion.layout.workbench)}
      >
        <ScaffoldWorkbench
          {...parts}
          onCardBody={(node): void => {
            cardContent.current = node instanceof HTMLElement ? node : null;
          }}
        />
      </div>
      <InspectorPanel
        layout={parts.layout}
        panelRef={inspectorRef}
        bodyRef={bodyRef}
      >
        {children}
      </InspectorPanel>
      <InspectorCapsule {...parts} capsuleRef={capsuleRef} />
    </>
  );
}
