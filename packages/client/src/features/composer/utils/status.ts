import type { ContextUsage, PlanEntry } from '@repo/contracts';

export const fullPercent = 100;

export const nearlyFullPercent = 90;

export const smartZonePercent = 20;

export const maximumTodoStepsHeight = 264;

export interface ComposerStatusProps {
  plan?: PlanEntry[];
  subagents?: ComposerWork;
  shells?: ComposerWork;
  // `onOpen` runs each time the Usage detail opens, to ask for a fresh reading.
  usage?: {
    limits: UsageLimit[];
    onOpen?: () => void;
    // The Agent account the limits count against, its page, and signing in with another.
    account?: {
      name: string;
      plan?: string;
      onManage: () => void;
      onSignInWithAnotherAccount?: () => void;
    };
    // Opens the Handoff dialog, to continue the Session on another Agent.
    onHandoff?: () => void;
  };
  context?: ComposerContext;
}

export interface ComposerWork {
  count: number;
  running: boolean;
  onPress: () => void;
}

export interface UsageLimit {
  label: string;
  usedPercent: number;
  resets?: string;
}

export type ComposerContext = ContextUsage & {
  onCompact?: () => void;
  onClear?: () => void;
};

export function contextEstimate(context: ComposerContext): string | undefined {
  if (context.scope === 'model-call')
    return 'Estimated from the last model call.';

  if (context.scope === 'unverified') return 'Agent-reported estimate.';

  return undefined;
}

export function contextDescription(context: ComposerContext): string {
  return (
    contextEstimate(context) ??
    'Instructions, tools, files and the conversation the Agent reads for its next reply.'
  );
}

export function contextZone(percent: number): 'smart' | 'dumb' {
  return percent < smartZonePercent ? 'smart' : 'dumb';
}

export function contextUsedLabel(context: ComposerContext): string {
  return `${context.scope ? '~' : ''}${compactNumber(context.used)}`;
}

export function contextFullness({ used, size }: ComposerContext): number {
  return size > 0 ? (used / size) * fullPercent : 0;
}

export function contextPercent(context: ComposerContext): number {
  return Math.round(contextFullness(context));
}

const compactTokens = new Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 0,
});

const tokenScales = [
  { divisor: 1_000_000_000_000, suffix: 't' },
  { divisor: 1_000_000_000, suffix: 'b' },
  { divisor: 1_000_000, suffix: 'm' },
  { divisor: 1_000, suffix: 'k' },
];

// Some native Intl implementations ignore compact notation. Keep the sheet's counts short there too.
export function compactNumber(value: number): string {
  const compact = compactTokens.format(value).toLowerCase();

  if (/[a-z]$/.test(compact)) return compact;

  const scale = tokenScales.find(({ divisor }) => Math.abs(value) >= divisor);

  return scale
    ? `${Math.round(value / scale.divisor)}${scale.suffix}`
    : compact;
}
