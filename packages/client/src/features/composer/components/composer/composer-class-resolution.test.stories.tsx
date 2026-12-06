import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import { BodyTextStyleProvider } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, Text as NativeText, View } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { Uniwind } from 'uniwind';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { Composer } from './composer';
import { ComposerTypography } from './composer-typography';

const meta = {
  ...composerTestMeta,
  title: 'Tests/Composer/ClassResolution',
};

export default meta;

/*
 * Uniwind on the web resolves a class by putting it on a hidden element and reading its computed style, twice at every mount.
 * This records the class of each of those reads, so a test can say which classes a screen's mount resolved.
 */
interface ClassRecording {
  classes: string[];
  stop: () => void;
}

function recordClassResolution(): ClassRecording {
  const read = window.getComputedStyle.bind(window);
  const classes: string[] = [];

  window.getComputedStyle = (element, ...rest): CSSStyleDeclaration => {
    if (element.parentElement?.style.display === 'none' && element.className)
      classes.push(element.className);

    return read(element, ...rest);
  };

  return {
    classes,
    stop: (): void => {
      window.getComputedStyle = read;
    },
  };
}

// The classes a Composer's typography resolves: the compact control size and the body size.
const controlClass = 'text-sm leading-5';

const bodyClass = 'font-sans type-body';

const timesResolved = (classes: string[], name: string): number =>
  classes.filter((resolved) => resolved === name).length;

// A Session opening mounts its Composer afresh; this draws one again on a press.
function RemountedComposer(
  props: Parameters<typeof composerProps>[0],
): React.JSX.Element {
  const [opened, setOpened] = useState(0);

  return (
    <BodyTextStyleProvider>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open again"
        onPress={() => setOpened((count) => count + 1)}
      >
        <NativeText>Open again</NativeText>
      </Pressable>
      <Composer key={opened} {...composerProps({ ...props })} />
    </BodyTextStyleProvider>
  );
}

export const ResolvesOnlyWhatItDraws: Story = {
  render: (args) => <RemountedComposer {...args} />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout(layoutWidths.wide);
    await canvas.findByRole('textbox', { name: 'Message' });
    const recording = recordClassResolution();

    try {
      await userEvent.click(canvas.getByRole('button', { name: 'Open again' }));
      await waitFor(() =>
        expect(canvas.getByRole('textbox', { name: 'Message' })).toBeVisible(),
      );
    } finally {
      recording.stop();
    }

    const resolved = recording.classes;

    // The recording works: a Composer resolves classes, though not these two.
    await expect(resolved.length).toBeGreaterThan(0);
    // The control size is for the phone's compact Composer, and the body size is the App's to resolve once.
    await expect(timesResolved(resolved, controlClass)).toBe(0);
    await expect(timesResolved(resolved, bodyClass)).toBe(0);
  },
};

// A compact Composer still resolves the control size it draws, and still not the body size.
export const CompactResolvesItsControlSize: Story = {
  render: () => <CompactOpened />,
  play: async ({ canvas, userEvent }) => {
    const recording = recordClassResolution();

    try {
      await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
      await canvas.findByText('Compact content');
    } finally {
      recording.stop();
    }

    await expect(
      timesResolved(recording.classes, controlClass),
    ).toBeGreaterThan(0);
    await expect(timesResolved(recording.classes, bodyClass)).toBe(0);
  },
};

// A compact Composer's typography, drawn on a press as a phone's Composer is.
function CompactOpened(): React.JSX.Element {
  const [opened, setOpened] = useState(false);

  return (
    <BodyTextStyleProvider>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Open"
        onPress={() => setOpened(true)}
      >
        <NativeText>Open</NativeText>
      </Pressable>
      {opened && (
        <ComposerTypography compact>
          <NativeText>Compact content</NativeText>
        </ComposerTypography>
      )}
    </BodyTextStyleProvider>
  );
}

// A control label, drawn in a Composer's typography scope.
function Scoped({ compact }: { compact: boolean }): React.JSX.Element {
  return (
    <ComposerTypography compact={compact}>
      <Button control label="Control label" />
    </ComposerTypography>
  );
}

// One column resolves the body style once above, the other at every label, as each Composer did before.
function SharedAndOwn(): React.JSX.Element {
  const [compact, setCompact] = useState(false);

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Toggle compact"
        onPress={() => setCompact((was) => !was)}
      >
        <NativeText>Toggle compact</NativeText>
      </Pressable>
      <View>
        <BodyTextStyleProvider>
          <Scoped compact={compact} />
        </BodyTextStyleProvider>
      </View>
      <View>
        <Scoped compact={compact} />
      </View>
    </>
  );
}

const themes: Parameters<typeof Uniwind.setTheme>[0][] = ['light', 'dark'];

const drawnType = (element: HTMLElement): string[] => {
  const { fontSize, lineHeight, fontFamily, fontWeight } =
    getComputedStyle(element);

  return [fontSize, lineHeight, fontFamily, fontWeight];
};

/*
 * The body style is resolved once above, outside the Composer's scoped variables. The Composer sets its roles to the
 * body's own size, so a control label reads the same either way, through Composer sizes, window widths and themes,
 * and no frame between two Composer sizes draws a label either way differently.
 */
export const SharedBodyStyleDrawsTheSame: Story = {
  render: () => <SharedAndOwn />,
  play: async ({ canvas, userEvent }) => {
    const sameType = async (): Promise<void> => {
      const [shared, own] = (await canvas.findAllByText('Control label')).map(
        drawnType,
      );

      await expect(shared).toEqual(own);
      await expect(own?.[0]).toMatch(/px$/);
    };

    // Every frame after a Composer size changes draws the label alike in both columns.
    const sameTypeEveryFrame = async (): Promise<void> => {
      for (let frame = 0; frame < 12; frame += 1) {
        await sameType();
        await new Promise<void>((next) => requestAnimationFrame(() => next()));
      }
    };

    for (const theme of themes) {
      Uniwind.setTheme(theme);

      for (const width of [layoutWidths.wide, layoutWidths.phone]) {
        await settleLayout(width);
        await sameType();
        await userEvent.click(
          canvas.getByRole('button', { name: 'Toggle compact' }),
        );
        await sameTypeEveryFrame();
        await settleLayout(width);
        await userEvent.click(
          canvas.getByRole('button', { name: 'Toggle compact' }),
        );
        await sameTypeEveryFrame();
      }
    }
  },
};
