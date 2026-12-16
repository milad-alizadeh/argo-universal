import type * as React from 'react';
import { ComposerTodos } from '../composer-status/composer-status';
import { WrittenPlan } from '../written-plan/written-plan';
import type {
  PlanLayout,
  WrittenPlanLayout,
  LivePlanLayout,
} from './composer-tray-types';
import type { ComposerLayout, ComposerProps } from './composer-types';
import { ComposerTypography } from './composer-typography';

// The Plan a wide window's tray holds: none while a request has the tray.
export function hasTrayPlan(layout: Pick<PlanLayout, 'props'>): boolean {
  return !hasRequest(layout) && hasPlan(layout);
}

function shownWrittenPlan({
  props,
}: Pick<WrittenPlanLayout, 'props'>): ComposerProps['writtenPlan'] {
  return props.permissionRequest ? undefined : props.writtenPlan;
}

function hasPlan(layout: Pick<PlanLayout, 'props'>): boolean {
  return Boolean(shownWrittenPlan(layout) || hasLivePlan(layout));
}

/*
 * The Session's file changes, drawn in the Composer's tray on every width: a plain group riding the Todos row, or,
 * with no Todos, the tray's own row with a disclosure to the Changes view. It draws no Pill — the tray is already
 * the surface, and the Composer carries none anywhere (owner, 2026-12-15).
 */
export function ComposerChangesBeside(
  layout: Pick<ComposerLayout, 'props'>,
): React.ReactNode {
  return layout.props.changes?.('beside') ?? null;
}

export function ComposerChangesRow(
  layout: Pick<ComposerLayout, 'props' | 'wide'>,
): React.JSX.Element | null {
  const changes = layout.props.changes?.('own');

  return changes ? (
    <TrayTypography wide={layout.wide}>{changes}</TrayTypography>
  ) : null;
}

/*
 * A tray row reads at the same size as the controls under it, so the Composer's two halves sit on one type scale:
 * Control on a phone, where ambient Body is 16/24 and would tower over the toolbar, and the window's own metrics
 * on a wide one. This is the toolbar's own rule (`ComposerSurface`), applied above the card as well.
 */
function TrayTypography({
  wide,
  children,
}: {
  wide: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  return <ComposerTypography compact={!wide}>{children}</ComposerTypography>;
}

// Whether the tray holds Changes at all, beside the Todos or as its own row.
export const hasTrayChanges = (
  layout: Pick<ComposerLayout, 'props'>,
): boolean => Boolean(layout.props.changes);

export function ComposerPlans(layout: PlanLayout): React.JSX.Element {
  return (
    <TrayTypography wide={layout.wide}>
      <ComposerLivePlan {...layout} />
      <ComposerWrittenPlan {...layout} />
    </TrayTypography>
  );
}

function ComposerLivePlan(layout: LivePlanLayout): React.JSX.Element | null {
  const entries = livePlan(layout);

  return entries?.length ? (
    <ComposerTodos
      entries={entries}
      disabled={layout.inactive}
      trailing={layout.changes}
    />
  ) : null;
}

function ComposerWrittenPlan(
  layout: WrittenPlanLayout,
): React.JSX.Element | null {
  const plan = shownWrittenPlan(layout);

  return plan ? (
    <WrittenPlan key={plan.planId} plan={plan} composerId={layout.composerId} />
  ) : null;
}

function livePlan(
  layout: Pick<LivePlanLayout, 'props'>,
): NonNullable<ComposerProps['status']>['plan'] {
  return layout.props.status?.plan;
}

function hasLivePlan(layout: Pick<LivePlanLayout, 'props'>): boolean {
  return Boolean(livePlan(layout)?.length);
}

function hasRequest({ props }: Pick<PlanLayout, 'props'>): boolean {
  return Boolean(props.permissionRequest || props.elicitation || props.callout);
}
