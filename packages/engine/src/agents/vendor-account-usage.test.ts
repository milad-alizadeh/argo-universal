import { expect, it } from 'vitest';
import { codexUsageBucketId } from './vendor';
import { claudeAccountUsage } from './vendor-claude-account-usage';
import { codexAccountUsage } from './vendor-codex-account-usage';

const observedAt = '2026-11-18T10:00:00.000Z';

const weeklyFable = 'Weekly Fable limit';

const resets = '2026-11-21T17:00:01.001686+00:00';

it('reads Claude’s all-model and scoped weekly limits without inventing a 5-hour reading', () => {
  const limits = claudeAccountUsage(
    {
      rate_limits: {
        five_hour: null,
        seven_day: { utilization: 54, resets_at: resets },
        model_scoped: [
          { display_name: 'Fable', utilization: 36, resets_at: resets },
        ],
        extra_usage: { is_enabled: true, utilization: 10 },
      },
    },
    observedAt,
  );

  expect(limits).toMatchObject([
    {
      id: 'seven_day',
      window: 'week',
      measure: { used: 0.54 },
      resetsAt: '2026-11-21T17:00:01.001Z',
    },
    { label: weeklyFable, window: 'week', measure: { used: 0.36 } },
    { label: 'Monthly extra usage', window: 'month', measure: { used: 0.1 } },
  ]);
  expect(limits?.[2]).not.toHaveProperty('resetsAt');
});

it('reads Codex duration and model buckets from the snapshot map without duplicating the default', () => {
  const primary = {
    usedPercent: 40,
    windowDurationMins: 300,
    resetsAt: 1795280400,
  };

  const codex = {
    limitId: codexUsageBucketId,
    primary,
    secondary: {
      usedPercent: 66,
      windowDurationMins: 10080,
      resetsAt: 1795512362,
    },
  };

  expect(
    codexAccountUsage(
      {
        rateLimits: codex,
        rateLimitsByLimitId: {
          codex,
          spark: {
            limitName: 'Spark',
            primary: {
              usedPercent: 5,
              windowDurationMins: 43200,
              resetsAt: null,
            },
          },
        },
      },
      observedAt,
      codexUsageBucketId,
    ),
  ).toMatchObject([
    { label: '5-hour limit', window: 'five_hour', measure: { used: 0.4 } },
    { label: 'Weekly limit', window: 'week', measure: { used: 0.66 } },
    { label: 'Spark monthly limit', window: 'month', measure: { used: 0.05 } },
  ]);
});

it('reads a provider-supplied scoped window even without its legacy alias', () => {
  expect(
    claudeAccountUsage(
      {
        rate_limits: {
          limits: [
            {
              kind: 'weekly_scoped',
              group: 'weekly',
              percent: 36,
              resets_at: resets,
              scope: { model: { display_name: 'Fable' } },
              is_active: false,
            },
          ],
        },
      },
      observedAt,
    ),
  ).toMatchObject([
    { label: weeklyFable, window: 'week', measure: { used: 0.36 } },
  ]);
});

// What claude-agent-acp 0.115 returned for a Max account at its weekly cap (Mac mini, 2026-12-05), with nothing but the account's own figures.
it('reads an account at its weekly cap as exhausted, with its reset, from a real get_usage reply', () => {
  const reset = '2026-12-05T17:00:00.461871+00:00';
  const scopedReset = '2026-12-05T17:00:00.462011+00:00';

  const limits = claudeAccountUsage(
    {
      subscription_type: 'max',
      rate_limits_available: true,
      rate_limits: {
        five_hour: null,
        seven_day: {
          utilization: 100,
          utilization_precise: 99.5,
          resets_at: reset,
          limit_dollars: null,
        },
        seven_day_opus: null,
        extra_usage: { is_enabled: false, utilization: null },
        limits: [
          {
            kind: 'weekly_all',
            group: 'weekly',
            percent: 100,
            resets_at: reset,
            severity: 'critical',
            is_active: true,
            scope: null,
          },
          {
            kind: 'weekly_scoped',
            group: 'weekly',
            percent: 100,
            resets_at: scopedReset,
            severity: 'critical',
            is_active: false,
            scope: {
              model: { display_name: 'Fable', id: null },
              surface: null,
            },
          },
        ],
        model_scoped: [
          { display_name: 'Fable', utilization: 100, resets_at: scopedReset },
        ],
      },
    },
    observedAt,
  );

  expect(limits).toMatchObject([
    {
      label: 'Weekly limit',
      capacity: 'exhausted',
      measure: { kind: 'fraction', used: 1 },
      resetsAt: '2026-12-05T17:00:00.461Z',
      observedAt,
    },
    {
      label: weeklyFable,
      model: 'fable',
      capacity: 'exhausted',
      resetsAt: '2026-12-05T17:00:00.462Z',
    },
  ]);
  expect(limits).toHaveLength(2);
});
