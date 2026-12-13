import { useContext } from 'react';
import type * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useReportComposerPills } from '#lib/product/composer-cover';
import { ComposerColumnGutter } from '#lib/product/session-column';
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

// The Session's file changes, a pill above a phone's tray. Everything else sits in the tray, as on a wide window.
export function ComposerChangesPill(
  layout: Pick<ComposerLayout, 'wide' | 'props'>,
): React.JSX.Element | null {
  return layout.wide || !layout.props.phonePill ? null : (
    <ComposerTypography compact>
      <ChangesPillRow pill={layout.props.phonePill} />
    </ComposerTypography>
  );
}

const phonePillInset = 8;

// The pill scrolls through the column gutter while keeping its resting inset.
function ChangesPillRow({
  pill,
}: {
  pill: React.ReactNode;
}): React.JSX.Element {
  const gutter = useContext(ComposerColumnGutter);

  return (
    <View
      className="pb-1 web:z-2"
      style={{ marginHorizontal: -gutter }}
      onLayout={useReportComposerPills()}
    >
      <ScrollView
        {...phoneScrollProps}
        contentContainerStyle={{ paddingHorizontal: gutter + phonePillInset }}
      >
        {pill}
      </ScrollView>
    </View>
  );
}

const phoneScrollProps = {
  className: 'flex-none',
  horizontal: true,
  showsHorizontalScrollIndicator: false,
  contentContainerClassName:
    'min-h-7 flex-grow flex-row items-center justify-center gap-2 py-2',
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
