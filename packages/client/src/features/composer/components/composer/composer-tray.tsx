import { LiquidGlass } from '@repo/kit/primitives/content/liquid-glass';
import { cn } from '@repo/kit/utils';
import type * as React from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { ElicitationSheet, PermissionRequest } from '#features/requests';
import { filledClass, useSessionFill } from '#lib/product/session-fill';
import { PromptQueue } from '../prompt-queue/prompt-queue';
import { ScreenShareCallout } from '../screen-share-callout/screen-share-callout';
import { phoneTrayCallGap, phoneTrayInset } from './composer-control-sizes';
import { conversationIsOpenHere } from './composer-edge';
import {
  composerPhoneTrayFrameClass,
  composerTopTrayTuckClass,
  composerTrayClass,
  composerTrayDividerClass,
} from './composer-tray-class';
import {
  ComposerChangesBeside,
  ComposerChangesRow,
  ComposerPlans,
  hasTrayChanges,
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
  const sections = traySections(layout);

  if (!sections.length) return null;

  const content = sections.map((section, index) =>
    sectionView(section, index, fillClass),
  );

  return liquidTray(layout) ? (
    <View
      testID="composer-tray"
      className={cn(liquidTrayClass(layout), fillClass)}
      style={phoneTrayStyle(layout)}
    >
      <LiquidGlass corners="container">
        <View className={inCall(layout) ? undefined : 'pb-3'}>{content}</View>
      </LiquidGlass>
    </View>
  ) : (
    <View testID="composer-tray" className={cn(trayClass, fillClass)}>
      {content}
    </View>
  );
}

// An iPhone's tray is Liquid Glass, as its field is; everything else draws the tray's own material.
const liquidTray = (layout: ComposerLayout): boolean =>
  !layout.wide && Platform.OS === 'ios';

// A call stands End and the microphone beside the field, so a tray that tucked under would hang over them.
const inCall = (layout: ComposerLayout): boolean =>
  conversationIsOpenHere(layout.props.conversation);

/*
 * Off a call the tray tucks under the field, so its sides never show in the field's rounded corner. In one it sits
 * clear above the field instead, with all four corners drawn, and keeps its width, so nothing jumps as End arrives.
 */
const liquidTrayClass = (layout: ComposerLayout): string =>
  cn(
    composerPhoneTrayFrameClass,
    'overflow-hidden',
    inCall(layout) ? 'rounded-2xl' : '-mb-3 rounded-t-2xl',
  );

/*
 * The side inset is the field's own radius, so the tray's sides meet the field's straight edges. In a call the
 * tray also stands clear of the field, where off one it tucks under through its class.
 */
function phoneTrayStyle(layout: ComposerLayout): ViewStyle {
  if (!inCall(layout)) return { marginHorizontal: phoneTrayInset };

  return {
    marginHorizontal: phoneTrayInset,
    marginBottom: phoneTrayCallGap,
  };
}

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
  [
    planSection(layout),
    changesSection(layout),
    queueSection(layout),
    requestSection(layout),
  ].filter((section) => section !== null);

function planSection(layout: ComposerLayout): TraySection | null {
  if (!hasTrayPlan(layout)) return null;

  return {
    key: 'plan',
    content: (
      <ComposerPlans
        {...layout}
        changes={<ComposerChangesBeside {...layout} />}
      />
    ),
  };
}

// With no Todos to ride, Changes is the tray's own row rather than a shape of its own above it.
function changesSection(layout: ComposerLayout): TraySection | null {
  if (hasTrayPlan(layout) || !hasTrayChanges(layout)) return null;

  return { key: 'changes', content: <ComposerChangesRow {...layout} /> };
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
