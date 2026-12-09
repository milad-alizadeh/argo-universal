import { permissionOptions } from '@repo/contracts';
import {
  agentOptionsProps,
  agentOptionsWithAlwaysReject,
  permissionProps,
} from '../request.mocks';
import type { PermissionRequestProps } from './permission-request';

// A story supplies the callbacks; a fixture is the request, what it would run and how it stands.
type PermissionRequestFixture = Omit<
  PermissionRequestProps,
  'onAnswer' | 'onBuildInNewSession' | 'onSavePlan'
>;

// The reason the Server gives when the request was answered somewhere else.
const answeredElsewhere = 'Already answered on another device';

const recorded = permissionProps({});

// The recorded request to run a Tool call: its title, the Agent's reason and the input it sent.
export const toolCallPermission = {
  request: recorded.request,
  input: recorded.input,
  reason: recorded.reason,
  state: { kind: 'open' },
} satisfies PermissionRequestFixture;

// The Agent offers two allow options, so the allow group leads with Allow once and takes a chevron.
export const severalAllowOptionsPermission = {
  ...toolCallPermission,
  request: agentOptionsProps({}).request,
} satisfies PermissionRequestFixture;

// The Agent offers two of each, so both groups take a chevron.
export const severalRejectOptionsPermission = {
  ...toolCallPermission,
  request: agentOptionsProps({ options: agentOptionsWithAlwaysReject }).request,
} satisfies PermissionRequestFixture;

// Answered on another device: the actions go quiet and the card says why.
export const answeredPermission = {
  ...toolCallPermission,
  state: { kind: 'answered', reason: answeredElsewhere },
} satisfies PermissionRequestFixture;

// Argo asks on the same Composer card before an Operation leaves the Agent's reach.
export const argoPermission = {
  request: {
    requestId: 'argo-request',
    toolCallId: 'argo-call',
    title: 'Archive Session',
    operation: {
      id: 'session.archive',
      description:
        'Archive an idle Session and remove its Checkout after the Undo window.',
      input: '{"sessionId":"review-session"}',
    },
    options: permissionOptions,
  },
  state: { kind: 'open' },
} satisfies PermissionRequestFixture;

// An Operation that asks by policy also offers Always allow, kept for the caller's Project.
export const argoAlwaysAllowPermission = {
  request: {
    requestId: 'argo-schedule-request',
    toolCallId: 'argo-schedule-call',
    title: 'Schedule Prompt',
    operation: {
      id: 'session.schedulePrompt',
      description:
        'Schedule a follow-up in an existing Session. Use onceAt for Once or intervalSeconds for Interval. Always allow lets Sessions started in argo-universal run Schedule Prompt in support-bot without asking, until you revoke it in Settings › Agent access.',
      input: '{"sessionId":"review-session","onceAt":1795600060000}',
    },
    options: [
      { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
      { optionId: 'allow_always', name: 'Always allow', kind: 'allow_always' },
      { optionId: 'reject_once', name: 'Deny', kind: 'reject_once' },
    ],
  },
  state: { kind: 'open' },
} satisfies PermissionRequestFixture;

export const longToolCallPermission = {
  ...toolCallPermission,
  input: Array.from(
    { length: 40 },
    (_, index) => `printf '%s\\n' 'Release checklist item ${index + 1}'`,
  ).join('\n'),
} satisfies PermissionRequestFixture;

// A Grok shell ask whose title is the command itself, about forty lines, with four answers.
const shellScript = [
  'set -euo pipefail',
  'cd "$HOME/Developer/argo/apps/universal-app"',
  'export RCT_NO_LAUNCH_PACKAGER=1',
  'export SENTRY_DISABLE_AUTO_UPLOAD=true',
  'DERIVED=/tmp/argo-derived',
  'rm -rf "$DERIVED"',
  'xcodebuild \\',
  '  -workspace ios/Argo.xcworkspace \\',
  '  -scheme Argo \\',
  '  -configuration Debug \\',
  '  -destination "platform=iOS Simulator,name=iPhone 17" \\',
  '  -derivedDataPath "$DERIVED" \\',
  '  -quiet \\',
  '  build',
  'APP="$DERIVED/Build/Products/Debug-iphonesimulator/Argo.app"',
  'test -d "$APP"',
  'xcrun simctl boot "iPhone 17" || true',
  'xcrun simctl bootstatus "iPhone 17" -b',
  'xcrun simctl install booted "$APP"',
  'xcrun simctl terminate booted dev.argo.app || true',
  'xcrun simctl launch booted dev.argo.app',
  'echo "launched"',
  'sleep 2',
  'xcrun simctl io booted screenshot /tmp/argo-permission.png',
  'ls -l /tmp/argo-permission.png',
  'log show --last 1m --predicate \'subsystem == "dev.argo.app"\' || true',
  'plutil -p "$APP/Info.plist" | head -n 20',
  'codesign -dv "$APP" 2>&1 || true',
  'du -sh "$APP"',
  'find "$APP" -name "*.bundle" -maxdepth 3',
  'echo "metro off"',
  'echo "packager skipped"',
  'echo "simulator ready"',
  'echo "app installed"',
  'echo "screenshot written"',
  'echo "logs read"',
  'echo "done"',
].join('\n');

export const shellScriptPermission = {
  ...toolCallPermission,
  request: {
    ...toolCallPermission.request,
    title: `Execute \`${shellScript}\``,
    options: agentOptionsWithAlwaysReject,
  },
  input: shellScript,
  reason: undefined,
} satisfies PermissionRequestFixture;
