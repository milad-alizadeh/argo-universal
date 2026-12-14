import { z } from 'zod';
import { iconName, iconSymbol } from '../kit-symbols/icon-schema';
import { productName } from '../product-identity';
import { pressHandler } from './kit-event-props';
import { rowBadgeProps } from './status-kit-props';

export const shortcutProps = z.object({
  modifiers: z
    .array(z.enum(['meta', 'ctrl', 'alt', 'shift']))
    .readonly()
    .describe('Required keyboard modifiers.'),
  key: z.string().min(1).describe('KeyboardEvent.key, such as Enter or c.'),
});

// An Alert answer has no icon; UIAlertAction.Style and Raycast's Alert.ActionStyle mark its role.
export const actionProps = z.object({
  label: z.string().min(1).describe('The Action label and accessible name.'),
  icon: iconSymbol
    .optional()
    .describe(
      `The leading icon: one of ${productName}’s, or an SF Symbol and Material Symbol pair, such as a Plugin’s own; a Screen header shows only Actions with one as buttons.`,
    ),
  subtitle: z
    .string()
    .min(1)
    .optional()
    .describe(
      'A second line under the label in a menu, such as where a choice lives; header buttons and Alerts leave it out.',
    ),
  shortcut: shortcutProps
    .optional()
    .describe('Desktop shortcut; Plugins cannot take reserved keys.'),
  tone: z
    .literal('danger')
    .optional()
    .describe('Destructive Actions appear last in their own Section.'),
  menuOnly: z
    .boolean()
    .optional()
    .describe(
      'Keep the Action in the overflow menu, never as a header button.',
    ),
  disabled: z
    .boolean()
    .optional()
    .describe('Disable activation without hiding the Action.'),
  selected: z
    .boolean()
    .optional()
    .describe(
      'Marks the chosen Action in a submenu of choices, drawn with a check; on a top-level header Action, the button of a view that is showing, drawn selected.',
    ),
  onPress: pressHandler.describe(
    'The navigation, Page state change or Operation call it makes, or a built-in App Action.',
  ),
  role: z
    .enum(['cancel', 'destructive'])
    .optional()
    .describe(
      'An Alert answer that dismisses the question, or one that destroys data.',
    ),
});

// An Action that opens a menu of its own: its keyed Action.Section children hold the entries, and a full header folds it into the overflow menu as a nested menu.
export const submenuActionProps = z.object({
  label: actionProps.shape.label,
  icon: iconName.describe(
    `The leading ${productName} icon; a Screen header shows only Actions with one as buttons, and a submenu needs one.`,
  ),
  badge: rowBadgeProps
    .optional()
    .describe('A count or status dot on the icon.'),
});

// An Action runs on press or opens a submenu; only a press Action has `onPress`.
export const actionEntryProps = z.union([actionProps, submenuActionProps]);

export const actionSectionProps = z.object({
  title: z.string().optional().describe('Optional Section heading.'),
});
