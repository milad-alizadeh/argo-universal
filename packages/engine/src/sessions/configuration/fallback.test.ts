import type { SessionConfigOption } from '@repo/contracts';
import { describe, expect, it } from 'vitest';
import { closestOfferedValue } from './fallback';

const selectOption = (
  overrides: Partial<Extract<SessionConfigOption, { type: 'select' }>>,
): Extract<SessionConfigOption, { type: 'select' }> => ({
  configId: 'model',
  name: 'Model',
  type: 'select',
  category: 'model',
  currentValue: 'default-model',
  options: [],
  ...overrides,
});

describe('closestOfferedValue', () => {
  it('picks the same model base with closest params for Cursor models', () => {
    const option = selectOption({
      currentValue: 'claude-4.5-sonnet',
      options: [
        { value: 'claude-4.5-sonnet', name: 'Claude 4.5 Sonnet' },
        { value: 'auto-smart[optimize_for=fast]', name: 'Auto Smart (Fast)' },
        { value: 'gpt-5.4', name: 'GPT-5.4' },
      ],
    });

    expect(
      closestOfferedValue(option, 'auto-smart[optimize_for=balanced]'),
    ).toBe('auto-smart[optimize_for=fast]');
  });

  it('falls back to a parent family member when Cursor auto-smart becomes auto', () => {
    const option = selectOption({
      currentValue: 'claude-4.5-sonnet',
      options: [
        { value: 'claude-4.5-sonnet', name: 'Claude 4.5 Sonnet' },
        { value: 'auto', name: 'Auto' },
      ],
    });

    expect(
      closestOfferedValue(option, 'auto-smart[optimize_for=balanced]'),
    ).toBe('auto');
  });

  it('picks the same model base with maximum matching params for Claude ACP models', () => {
    const option = selectOption({
      currentValue: 'claude-sonnet-4-6[context=200k]',
      options: [
        { value: 'claude-sonnet-4-6[context=200k]', name: 'Sonnet 4.6' },
        {
          value: 'claude-opus-5-5[context=200k,effort=high,fast=true]',
          name: 'Opus 5.5 High Fast',
        },
        {
          value: 'claude-opus-5-5[context=200k,effort=medium,fast=false]',
          name: 'Opus 5.5 Medium',
        },
      ],
    });

    expect(
      closestOfferedValue(
        option,
        'claude-opus-5-5[context=300k,effort=medium,fast=false]',
      ),
    ).toBe('claude-opus-5-5[context=200k,effort=medium,fast=false]');
  });

  it('picks the same model family across versions and preserves matching params', () => {
    const option = selectOption({
      currentValue: 'claude-sonnet-4-6[context=200k]',
      options: [
        { value: 'claude-sonnet-4-6[context=200k]', name: 'Sonnet 4.6' },
        {
          value: 'claude-opus-4-6[context=1m,effort=high,fast=false]',
          name: 'Opus 4.6 High',
        },
        {
          value: 'claude-opus-4-6[context=1m,effort=medium,fast=false]',
          name: 'Opus 4.6 Medium',
        },
      ],
    });

    expect(
      closestOfferedValue(
        option,
        'claude-opus-5-5[context=300k,effort=medium,fast=false]',
      ),
    ).toBe('claude-opus-4-6[context=1m,effort=medium,fast=false]');
  });

  it('falls back to the Agent default when no model shares the family', () => {
    const option = selectOption({
      currentValue: 'default',
      options: [
        { value: 'default', name: 'Default' },
        { value: 'large', name: 'Large' },
      ],
    });

    expect(closestOfferedValue(option, 'small')).toBe('default');
  });

  it('falls back to the Agent default for unavailable non-model options', () => {
    const option = selectOption({
      configId: 'mode',
      name: 'Mode',
      category: 'mode',
      currentValue: 'code',
      options: [
        { value: 'code', name: 'Code' },
        { value: 'plan', name: 'Plan' },
      ],
    });

    expect(closestOfferedValue(option, 'read-only')).toBe('code');
  });

  it('falls back to the Agent default for boolean options with non-boolean values', () => {
    const option: SessionConfigOption = {
      configId: 'fast',
      name: 'Fast',
      type: 'boolean',
      currentValue: false,
    };

    expect(closestOfferedValue(option, 'yes')).toBe(false);
  });
});
