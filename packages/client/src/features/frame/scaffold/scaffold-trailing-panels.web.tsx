import { glassMaterialClass } from '@repo/kit/primitives/content/liquid-glass';
import { cn } from '@repo/kit/utils';
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  type Ref,
  useRef,
  useState,
} from 'react';
import { bandWorkbench } from '#lib/product/window-band';
import { useStableContentWidth } from '../components/frame-pane/stable-content-width';
import {
  inspectorShift,
  type TrailingRest,
  useTrailingPanelMotion,
} from '../hooks/use-trailing-panel-motion.web';
import type { PaneSpan } from '../utils/pane-shift';
import { trailingPill } from './band-geometry';
import { bandGeometryInput } from './band-input';
import type { TrailingPanelsProps } from './scaffold-trailing-panels';
import { ScaffoldWorkbench } from './scaffold-workbench';
import type { ScaffoldLayout } from './use-scaffold-layout';

// How far past the window's edge the closed Inspector waits, so its shadow never shows there.
const shadowRoom = 48;

/*
 * The Workbench's clip runs from far before the page to the Inspector's leading edge. It is this wide so that it moves
 * with the edge by translation alone and still covers wherever the Workbench can sit.
 */
const clipWidth = (layout: ScaffoldLayout): number => layout.width * 2;

const sameSpan = (a: PaneSpan, b: PaneSpan): boolean =>
  a.offset === b.offset && a.width === b.width;

// The span while shown, else the last one shown: a hidden panel keeps its laid-out box and only slides away.
function useLastSpan(
  span: PaneSpan,
  shown: boolean,
  first: PaneSpan,
): PaneSpan {
  const [last, setLast] = useState(shown ? span : first);

  if (shown && !sameSpan(last, span)) setLast(span);

  return shown ? span : last;
}

/*
 * Where the panels rest. The open Inspector rests at its place and the closed one past the window's edge, at the
 * width it last had open. The shown Workbench rests at its place; a hidden one keeps its box, at or past the
 * Inspector's leading edge, so it slides under the Inspector or the edge sweeps over it, and never shrinks.
 */
function useTrailingRest(layout: ScaffoldLayout): TrailingRest {
  const { inspector, workbench, measures } = layout;
  const closedEdge = layout.width + shadowRoom;
  const edge = inspector.open ? inspector.offset : closedEdge;

  const lastInspector = useLastSpan(inspector, inspector.open, {
    offset: closedEdge,
    width: 0,
  });

  const workbenchShown = workbench.width > 0;

  const lastWorkbench = useLastSpan(workbench, workbenchShown, {
    offset: edge,
    width: measures.workbenchWidth,
  });

  return {
    inspector: lastInspector,
    inspectorOpen: inspector.open,
    edge,
    workbench: workbenchShown
      ? workbench
      : { ...lastWorkbench, offset: Math.max(lastWorkbench.offset, edge) },
    workbenchShown,
  };
}

/*
 * A holder takes no presses of its own: the inline style outranks the `box-none` parent's rule, which hands presses
 * back to its direct children.
 */
const holderStyle = (shown: boolean): CSSProperties => ({
  pointerEvents: 'none',
  visibility: shown ? 'visible' : 'hidden',
});

const translated = (shift: number): CSSProperties => ({
  transform: `translateX(${shift}px)`,
});

interface InspectorPanelProps {
  layout: ScaffoldLayout;
  rest: TrailingRest;
  panelRef: Ref<HTMLDivElement>;
  moverRef: Ref<HTMLDivElement>;
  children: ReactNode;
}

interface InspectorBodyProps {
  open: boolean;
  width: number;
  children: ReactNode;
}

function InspectorBody({
  open,
  width,
  children,
}: InspectorBodyProps): ReactElement {
  return (
    <>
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
        aria-hidden={!open}
        inert={!open}
        className={cn(
          'flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl',
          open && 'pointer-events-auto',
        )}
      >
        <div
          data-testid="desktop-inspector-content"
          style={{ width }}
          className="flex min-h-0 flex-1 flex-col"
        >
          {children}
        </div>
      </div>
    </>
  );
}

// The panel keeps its open width while it slides away, so its content lays out once and never squeezes.
function InspectorPanel({
  layout,
  rest,
  panelRef,
  moverRef,
  children,
}: InspectorPanelProps): ReactElement {
  const { inspector, measures } = layout;
  const width = useStableContentWidth(inspector.width);

  return (
    <div
      ref={panelRef}
      className="pointer-events-none absolute"
      style={{
        ...holderStyle(inspector.open),
        left: rest.inspector.offset,
        width: rest.inspector.width,
        top: -measures.titleBarHeight,
        bottom: measures.inset,
      }}
    >
      <div
        ref={moverRef}
        className="absolute inset-0 flex flex-col"
        style={translated(inspectorShift(rest))}
      >
        <InspectorBody open={inspector.open} width={width}>
          {children}
        </InspectorBody>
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

interface WorkbenchClipProps {
  parts: Omit<TrailingPanelsProps, 'children'>;
  rest: TrailingRest;
  holderRef: Ref<HTMLDivElement>;
  clipRef: Ref<HTMLDivElement>;
  moverRef: Ref<HTMLDivElement>;
}

/*
 * The Workbench shows only before the Inspector's leading edge: the clip moves with the glass, so the Inspector slides
 * over the Workbench and the Workbench out from under it, and no card ever shows through the glass. `overflow: hidden`
 * clips without making a backdrop root, so the cards' glass keeps its blur.
 */
function WorkbenchClip({
  parts,
  rest,
  holderRef,
  clipRef,
  moverRef,
}: WorkbenchClipProps): ReactElement {
  const { layout, scaffold } = parts;
  const top = layout.safeTop + layout.panesTop;
  const clipLeft = rest.edge - clipWidth(layout);

  return (
    <div
      ref={holderRef}
      className="pointer-events-none absolute inset-x-0 bottom-0"
      style={{ ...holderStyle(rest.workbenchShown), top: -top }}
    >
      <div
        ref={clipRef}
        data-testid="workbench-clip"
        className="pointer-events-none absolute bottom-0 top-0 overflow-hidden"
        style={{
          pointerEvents: 'none',
          left: clipLeft,
          width: clipWidth(layout),
        }}
      >
        <div
          ref={moverRef}
          data-testid={
            bandWorkbench(scaffold.band) ? 'desktop-workbench' : undefined
          }
          className="pointer-events-none absolute bottom-frame-inset flex flex-col"
          style={{
            top,
            left: rest.workbench.offset - clipLeft,
            width: rest.workbench.width,
          }}
        >
          <ScaffoldWorkbench {...parts} />
        </div>
      </div>
    </div>
  );
}

const panelMotion = (
  layout: ScaffoldLayout,
  rest: TrailingRest,
): Parameters<typeof useTrailingPanelMotion>[1] => ({
  ...layout.motion,
  windowWidth: layout.width,
  rest,
});

export function ScaffoldTrailingPanels({
  children,
  ...parts
}: TrailingPanelsProps): ReactElement {
  const rest = useTrailingRest(parts.layout);
  const inspectorRef = useRef<HTMLDivElement>(null);
  const inspectorMoverRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const workbenchRef = useRef<HTMLDivElement>(null);
  const workbenchMoverRef = useRef<HTMLDivElement>(null);
  const capsuleRef = useRef<HTMLDivElement>(null);

  useTrailingPanelMotion(
    {
      inspector: inspectorRef,
      inspectorMover: inspectorMoverRef,
      clip: clipRef,
      workbench: workbenchRef,
      workbenchMover: workbenchMoverRef,
      capsule: capsuleRef,
    },
    panelMotion(parts.layout, rest),
  );

  return (
    <>
      <WorkbenchClip
        parts={parts}
        rest={rest}
        holderRef={workbenchRef}
        clipRef={clipRef}
        moverRef={workbenchMoverRef}
      />
      <InspectorPanel
        layout={parts.layout}
        rest={rest}
        panelRef={inspectorRef}
        moverRef={inspectorMoverRef}
      >
        {children}
      </InspectorPanel>
      <InspectorCapsule {...parts} capsuleRef={capsuleRef} />
    </>
  );
}
