import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { expect, fn, waitFor, within } from 'storybook/test';
import { expectRowInsideScroll } from '../../../../../mocks/composer-configuration/scroll-reachability';
import { composerLongSettingsOptions } from '../../../../../mocks/composer-mock';
import { ComposerAgentModelControl } from './composer-configuration';
import { parameterizedModelOptions } from './composer-configuration-fixtures';
import {
  agentModelLabel,
  configuration,
  pickerStoryMeta,
} from './picker-story-fixtures';

const onConfigChange = fn();

// An Agent with a Fast mode switch and two other select options beside its model and effort.
const meta = {
  ...pickerStoryMeta,
  title: 'Tests/Composer/ComposerConfiguration/Options',
  args: {
    disabled: false,
    configuration: {
      ...configuration,
      configOptions: [
        ...configuration.configOptions,
        ...composerLongSettingsOptions,
      ],
      onConfigChange,
    },
  },
  beforeEach: (): void => {
    onConfigChange.mockClear();
  },
} satisfies Meta<typeof ComposerAgentModelControl>;

export default meta;

type Story = StoryObj<typeof meta>;

type PlayContext = Parameters<NonNullable<Story['play']>>[0];

const overlay = within(document.body);

async function openConfigure(
  { canvas, userEvent }: PlayContext,
  width: number,
): Promise<void> {
  await settleLayout(width);
  await userEvent.click(canvas.getByRole('button', { name: agentModelLabel }));
}

async function openOption(
  context: PlayContext,
  { width, row }: { width: number; row: RegExp },
): Promise<void> {
  await openConfigure(context, width);
  await context.userEvent.click(
    await overlay.findByRole('button', { name: row }),
  );
}

// No Settings menu: any other select option is a Configure row that opens its own choices.
function otherOption(width: number): Story {
  return {
    play: async (context) => {
      await openOption(context, { width, row: /^Response style, Concise/ });
      await context.userEvent.click(
        await overlay.findByRole('radio', { name: 'Detailed' }),
      );
      await expect(onConfigChange).toHaveBeenCalledWith(
        'response-style',
        'detailed',
      );
    },
  };
}

export const OtherOptionOpensItsChoicesWide = otherOption(layoutWidths.wide);

export const OtherOptionOpensItsChoicesPhone = otherOption(layoutWidths.phone);

const lastProfile = 'Profile 40';

const lastProfilePick = ['profile', 'profile-40'] as const;

// The list draws its rows as they scroll in, so it scrolls to the end before the last is found.
async function lastProfileInsideScroll(): Promise<HTMLElement> {
  const profiles = await overlay.findByRole('radiogroup', { name: 'Profile' });
  await waitFor(() =>
    expect(profiles.scrollHeight).toBeGreaterThan(profiles.clientHeight),
  );
  profiles.scrollTop = profiles.scrollHeight;
  const last = await overlay.findByRole('radio', { name: lastProfile });
  await waitFor(() => expectRowInsideScroll(profiles, last));

  return last;
}

// Long choices scroll inside their popover or sheet page, which stays within the window.
function longOption(width: number): Story {
  return {
    play: async (context) => {
      await openOption(context, { width, row: /^Profile,/ });
      const last = await lastProfileInsideScroll();
      await waitFor(() =>
        expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
          window.innerHeight,
        ),
      );
      await context.userEvent.click(last);
      await expect(onConfigChange).toHaveBeenCalledWith(...lastProfilePick);
    },
  };
}

export const LongOptionReachableWide = longOption(layoutWidths.wide);

export const LongOptionReachablePhone = longOption(layoutWidths.phone);

// Fast mode is a switch in Configure that the keyboard toggles.
function spaceTogglesFastMode(width: number): Story {
  return {
    play: async (context) => {
      await openConfigure(context, width);
      const fast = await overlay.findByRole('switch', { name: 'Fast mode' });
      fast.focus();
      await context.userEvent.keyboard(' ');
      await expect(onConfigChange).toHaveBeenCalledWith('fast', true);
    },
  };
}

export const SpaceTogglesFastModeWide = spaceTogglesFastMode(layoutWidths.wide);

export const SpaceTogglesFastModePhone = spaceTogglesFastMode(
  layoutWidths.phone,
);

// Cursor's parameterized model options: Effort is not shadowed by Thinking, Fast and Thinking are toggles sending string booleans, and Context is a picker.
export const ParameterizedModelControls: Story = {
  args: {
    disabled: false,
    configuration: {
      ...parameterizedModelOptions.configuration,
      configOptions: parameterizedModelOptions.configuration.configOptions.map(
        (option) =>
          option.type === 'select' && option.configId === 'effort'
            ? {
                ...option,
                options: [
                  { value: 'low', name: 'Low' },
                  { value: 'medium', name: 'Medium' },
                  { value: 'high', name: 'High' },
                ],
              }
            : option,
      ),
      onConfigChange,
    },
  },
  play: async (context) => {
    await settleLayout(layoutWidths.wide);
    await expect(
      context.canvas.getByTestId('fast-mode-on'),
    ).toBeInTheDocument();
    await context.userEvent.click(
      context.canvas.getByRole('button', { name: agentModelLabel }),
    );
    await expect(
      await overlay.findByRole('button', { name: /^Context, 300K/ }),
    ).toBeInTheDocument();

    const thinking = await overlay.findByRole('switch', { name: 'Thinking' });
    const fast = await overlay.findByRole('switch', { name: 'Fast' });

    await expect(thinking).toBeChecked();
    await expect(fast).toBeChecked();

    await context.userEvent.click(fast);
    await expect(onConfigChange).toHaveBeenCalledWith('fast', 'false');

    await context.userEvent.click(thinking);
    await expect(onConfigChange).toHaveBeenCalledWith('thinking', 'false');

    const effortGroup = await overlay.findByRole('group', { name: 'Effort' });

    await context.userEvent.click(
      within(effortGroup).getByRole('button', { name: 'Medium' }),
    );

    await expect(onConfigChange).toHaveBeenCalledWith('effort', 'medium');
  },
};
