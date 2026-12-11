import { expect, it } from 'vitest';
import { supportsSteering } from './steering';

it.each([
  ['@agentclientprotocol/codex-acp', '2.4.0'],
  ['@agentclientprotocol/claude-agent-acp', '0.97.0'],
  ['cursor', '2026.12.04'],
  ['unknown', '0.0.1'],
] as const)(
  'enables steering for any agent advertising the capability (%s %s)',
  (name, version) => {
    expect(
      supportsSteering({
        protocolVersion: 1,
        agentInfo: { name, version },
        _meta: { steering: { supported: true } },
      }),
    ).toBe(true);
  },
);

it('enables steering when agentInfo is omitted but capability is advertised', () => {
  expect(
    supportsSteering({
      protocolVersion: 1,
      _meta: { steering: { supported: true } },
    }),
  ).toBe(true);
});

it.each([undefined, {}, { steering: { supported: false } }])(
  'requires explicit capability advertisement: %j',
  (_meta) => {
    expect(
      supportsSteering({
        protocolVersion: 1,
        agentInfo: { name: '@agentclientprotocol/codex-acp', version: '2.4.0' },
        _meta,
      }),
    ).toBe(false);
  },
);
