import type * as React from 'react';
import { ScrollView } from 'react-native';
import { ComposerTodos } from '../composer-status/composer-status';
import { WrittenPlan } from '../written-plan/written-plan';
import { composerTrayRowClass } from './composer-tray-class';
import type {
  PlanLayout,
  WrittenPlanLayout,
  LivePlanLayout,
} from './composer-tray-types';
import type { ComposerProps } from './composer-types';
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
 * What a phone's tray shows in its top row: the Session's file changes and the Plan, as a wide window's tray holds
 * it. Subagents and Background Tasks live in the Workbench, so the tray carries no pill for them.
 */
export function hasPhonePills(layout: Pick<PlanLayout, 'props'>): boolean {
  return Boolean(layout.props.phonePill) || hasPlan(layout);
}

// The pills of a phone's tray, in the wide tray's row, scrolling sideways when they outgrow it.
export function ComposerPhonePills(layout: PlanLayout): React.JSX.Element {
  return (
    <ComposerTypography compact>
      <ScrollView {...phoneScrollProps}>
        {layout.props.phonePill}
        <ComposerPlans {...layout} />
      </ScrollView>
    </ComposerTypography>
  );
}

const phoneScrollProps = {
  className: 'flex-none',
  horizontal: true,
  showsHorizontalScrollIndicator: false,
  contentContainerClassName: composerTrayRowClass,
} as const;

export function ComposerPlans(layout: PlanLayout): React.JSX.Element {
  return (
    <>
      <ComposerLivePlan {...layout} />
      <ComposerWrittenPlan {...layout} />
    </>
  );
}

function ComposerLivePlan(layout: LivePlanLayout): React.JSX.Element | null {
  const entries = livePlan(layout);

  return entries?.length ? (
    <ComposerTodos entries={entries} disabled={layout.inactive} />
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
