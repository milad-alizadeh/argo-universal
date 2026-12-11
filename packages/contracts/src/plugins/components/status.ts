import { z } from 'zod';
import { statusDotDefaults, tones } from '../../kit-tokens';
import { productName } from '../../product-identity';
import { emptyStateProps } from '../core-kit-props';
import { defineKitComponent } from '../define-kit-component';
import { optionalLabel, stringLabel } from '../kit-component-props';
import { calloutProps } from '../presentation-kit-props';
import { signInProps } from '../sign-in-kit-props';
import { pillProps, progressBarProps } from '../status-kit-props';

export const statusComponents = {
  ProgressBar: defineKitComponent(
    'A determinate progress indicator with an optional running sweep.',
    progressBarProps,
    {
      group: 'status',
      accessibility: {
        keyboard: 'ProgressBar adds no keyboard focus stop or shortcut.',
        voiceOver:
          'VoiceOver exposes a progress indicator and announces its value with accessibilityLabel when supplied.',
        talkBack:
          'TalkBack exposes a progress indicator and announces its value with accessibilityLabel when supplied.',
      },
    },
  ),
  Pill: defineKitComponent(
    'A semantic label or interactive control with shared pill geometry and supported glass material.',
    pillProps,
    {
      group: 'status',
    },
  ),
  EmptyState: defineKitComponent(
    'A centred message for an empty container with an optional icon, description, and one action.',
    emptyStateProps,
    {
      group: 'status',
      slots: { action: ['Button'] },
      appearance: `Uses ${productName} semantic tokens and the approved EmptyState master; its icon illustration is decorative.`,
      accessibility: {
        label:
          'The required `title` is a heading, followed by the optional description and action.',
        keyboard:
          'The container is not focusable. Its optional Button uses its standard keyboard behavior.',
        voiceOver:
          'Reads the title as a heading, then the optional description and action.',
      },
    },
  ),
  SignIn: defineKitComponent(
    'A Plugin’s sign-in to one service: the step beside the service’s mark, then FieldGroup rows.',
    signInProps,
    {
      group: 'status',
      slots: { mark: ['Svg', 'Image', 'Icon'] },
      children: [
        'FieldGroup.Link',
        'FieldGroup.Value',
        'FieldGroup.TextField',
        'FieldGroup.SecretField',
      ] as const,
      appearance:
        'Keeps to the Settings content column. The mark is a rounded tile; with no `mark`, the App draws the Plugin’s own icon in it.',
      accessibility: {
        label:
          'The `title` is a heading; `service` names the mark. Each row is a FieldGroup row with its own label.',
        keyboard: 'Each row takes focus in order, as FieldGroup rows do.',
        voiceOver:
          'Reads the title as a heading, the description, then the rows and the footer.',
      },
    },
  ),
  StatusDot: defineKitComponent(
    'A compact semantic status mark with an optional pulse.',
    z.object({
      tone: z.enum(tones).describe(`The ${productName} semantic status tone.`),
      size: z
        .enum(['sm', 'md'])
        .optional()
        .meta({ default: statusDotDefaults.size })
        .describe('The status mark size.'),
      pulse: z
        .boolean()
        .optional()
        .meta({ default: statusDotDefaults.pulse })
        .describe('Whether to animate the status pulse.'),
      progress: z
        .number()
        .min(0)
        .max(1)
        .optional()
        .describe(
          'A share of work done, from 0 to 1: the mark draws as a ring that fills like a pie instead of a dot.',
        ),
      accessibilityLabel: optionalLabel,
    }),
    {
      group: 'status',
      wire: false,
      label:
        'Provide `accessibilityLabel` when the status mark conveys information.',
      accessibility: {
        keyboard:
          'StatusDot adds no keyboard focus stop; informative status is announced in reading order.',
        voiceOver:
          'VoiceOver skips a decorative StatusDot and announces accessibilityLabel when the mark conveys status.',
        talkBack:
          'TalkBack skips a decorative StatusDot and announces accessibilityLabel when the mark conveys status.',
      },
    },
  ),
  Spinner: defineKitComponent(
    'An indeterminate progress indicator.',
    z.object({ accessibilityLabel: stringLabel }),
    {
      group: 'status',
      label: 'The required accessibilityLabel names the loading work.',
      accessibility: {
        keyboard: 'Spinner adds no keyboard focus stop or shortcut.',
        voiceOver:
          'VoiceOver exposes an indeterminate progress indicator and announces Loading, or the supplied accessibilityLabel.',
        talkBack:
          'TalkBack exposes an indeterminate progress indicator and announces Loading, or the supplied accessibilityLabel.',
      },
    },
  ),
  Callout: defineKitComponent(
    'A heading, description, detail, and optional actions, drawn in place: a page that failed to load says so with a danger Callout and a Button to try again.',
    calloutProps,
    {
      group: 'status',
      events: { onPress: z.undefined() },
      accessibility: {
        keyboard:
          'The Callout title and description remain in reading order; keyboard focus reaches its actions in platform order.',
        voiceOver:
          'VoiceOver reads the Callout title and description before announcing its optional actions.',
        talkBack:
          'TalkBack reads the Callout title and description before announcing its optional actions.',
      },
      slots: { actions: ['Button', 'IconButton'] },
    },
  ),
};
