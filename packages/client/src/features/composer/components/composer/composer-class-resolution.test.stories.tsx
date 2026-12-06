import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import { Button } from '@repo/kit/primitives/actions/button';
import { BodyTextStyleProvider } from '@repo/kit/primitives/content/text';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, Text as NativeText, View } from 'react-native';
import { expect } from 'storybook/test';
import { Uniwind } from 'uniwind';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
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

// A Composer's typography scope, drawn on a press as a Session opening draws it afresh.
function OpenedTypography({
  compact,
}: {
  compact: boolean;
}): React.JSX.Element {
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
        <ComposerTypography compact={compact}>
          <NativeText>Typography content</NativeText>
        </ComposerTypography>
      )}
    </BodyTextStyleProvider>
  );
}

async function classesResolvedOnOpen(
  canvas: Parameters<NonNullable<Story['play']>>[0]['canvas'],
  userEvent: Parameters<NonNullable<Story['play']>>[0]['userEvent'],
): Promise<string[]> {
  const recording = recordClassResolution();

  try {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    await canvas.findByText('Typography content');
  } finally {
    recording.stop();
  }

  return recording.classes;
}

// The scope is drawn at its own size and not the other's; the whole Composer mounts other parts as its width settles, so the scope is what is read.
export const WideResolvesNothingItDoesNotDraw: Story = {
  render: () => <OpenedTypography compact={false} />,
  play: async ({ canvas, userEvent }) => {
    const resolved = await classesResolvedOnOpen(canvas, userEvent);

    // The control size is for the phone's compact Composer, and the body size is the App's to resolve once.
    await expect(timesResolved(resolved, controlClass)).toBe(0);
    await expect(timesResolved(resolved, bodyClass)).toBe(0);
  },
};

// A compact scope still resolves the control size it draws, and still not the body size; this also shows the recording reads.
export const CompactResolvesItsControlSize: Story = {
  render: () => <OpenedTypography compact />,
  play: async ({ canvas, userEvent }) => {
    const resolved = await classesResolvedOnOpen(canvas, userEvent);

    await expect(timesResolved(resolved, controlClass)).toBeGreaterThan(0);
    await expect(timesResolved(resolved, bodyClass)).toBe(0);
  },
};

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
