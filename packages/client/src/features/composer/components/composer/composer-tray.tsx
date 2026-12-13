import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Platform, View } from 'react-native';
import { ElicitationSheet, PermissionRequest } from '#features/requests';
import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { useReportComposerPills } from '#lib/product/composer-cover';
import { filledClass, useSessionFill } from '#lib/product/session-fill';
import { PromptQueue } from '../prompt-queue/prompt-queue';
import { ScreenShareCallout } from '../screen-share-callout/screen-share-callout';
import {
  composerTopTrayTuckClass,
  composerTrayClass,
  composerTrayDividerClass,
  composerTrayFrameClass,
} from './composer-tray-class';
import {
  ComposerPhonePills,
  ComposerPlans,
  hasPhonePills,
  hasTrayPlan,
} from './composer-trays';
import type { ComposerLayout } from './composer-types';

const trayClass = cn(
  composerTrayClass,
  composerTopTrayTuckClass,
  'rounded-t-2xl overflow-hidden',
);

interface TraySection {
  key: string;
  content: React.ReactNode;
  // The section that takes the height a filled Session column leaves.
  fills?: boolean;
}

// What sits above the card: the desktop's one tray, on a phone as on a wide window.
export function ComposerTray(layout: ComposerLayout): React.JSX.Element | null {
  const fillClass = useSessionFill().filled ? filledClass : undefined;
  const report = useReportComposerPills();
  const sections = layout.wide ? traySections(layout) : phoneSections(layout);

  if (!sections.length) return null;

  const content = sections.map((section, index) =>
    sectionView(section, index, fillClass),
  );

  return liquidTray(layout) ? (
    <View
      testID="composer-tray"
      className={cn(liquidTrayClass, fillClass)}
      onLayout={report}
    >
      <LiquidGlass corners="container">
        <View className="pb-3">{content}</View>
      </LiquidGlass>
    </View>
  ) : (
    <View
      testID="composer-tray"
      className={cn(trayClass, fillClass)}
      onLayout={layout.wide ? undefined : report}
    >
      {content}
    </View>
  );
}

// An iPhone's tray is Liquid Glass, as its field is; everything else draws the tray's own material.
const liquidTray = (layout: ComposerLayout): boolean =>
  !layout.wide && Platform.OS === 'ios';

const liquidTrayClass = cn(
  composerTrayFrameClass,
  '-mb-3 rounded-t-2xl overflow-hidden',
);

const sectionView = (
  section: TraySection,
  index: number,
  fillClass: string | undefined,
): React.JSX.Element => (
  <View key={section.key} className={sectionClass(section, index, fillClass)}>
    {section.content}
  </View>
);

const sectionClass = (
  section: TraySection,
  index: number,
  fillClass: string | undefined,
): string =>
  cn(index > 0 && composerTrayDividerClass, section.fills && fillClass);

const traySections = (layout: ComposerLayout): TraySection[] =>
  [planSection(layout), queueSection(layout), requestSection(layout)].filter(
    (section) => section !== null,
  );

function planSection(layout: ComposerLayout): TraySection | null {
  if (!hasTrayPlan(layout)) return null;

  return { key: 'plan', content: <ComposerPlans {...layout} /> };
}

function queueSection({ props }: ComposerLayout): TraySection | null {
  const queue = props.promptQueue;

  if (!queue?.queue.items.length) return null;

  return { key: 'queue', content: <PromptQueue {...queue} /> };
}

function requestSection(layout: ComposerLayout): TraySection | null {
  const content = requestContent(layout);

  return content ? { key: 'request', content, fills: true } : null;
}

// A phone's tray: its pills where a wide window has the Plan, then the same Queued Prompts and request.
const phoneSections = (layout: ComposerLayout): TraySection[] =>
  [pillsSection(layout), queueSection(layout), requestSection(layout)].filter(
    (section) => section !== null,
  );

function pillsSection(layout: ComposerLayout): TraySection | null {
  if (!hasPhonePills(layout)) return null;

  return { key: 'pills', content: <ComposerPhonePills {...layout} /> };
}

// A running Screen share shows above whatever else the tray holds, so the person can always see it and stop it.
function requestContent(layout: ComposerLayout): React.ReactNode {
  const share = layout.props.screenShare;
  const content = trayRequest(layout);

  if (!share?.active) return content;

  return (
    <>
      <ScreenShareCallout onStop={share.onStop} />
      {content}
    </>
  );
}

function trayRequest({ props }: ComposerLayout): React.ReactNode {
  if (props.permissionRequest)
    return <PermissionRequest {...props.permissionRequest} />;

  if (props.elicitation)
    return (
      <ElicitationSheet
        key={props.elicitation.request.requestId}
        {...props.elicitation}
      />
    );

  return props.callout;
}
