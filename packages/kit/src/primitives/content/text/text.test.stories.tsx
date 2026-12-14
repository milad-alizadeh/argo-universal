import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { memo, Profiler, useState, type ReactElement } from 'react';
import { Dimensions } from 'react-native';
import { useLocaleContext } from 'react-native-web';
import { expect, spyOn } from 'storybook/test';
import { renderCounter } from '#mocks/render-counts';
import { Text } from './text';

const meta = {
  title: 'Tests/Design System/Primitives/Content/Text',
  tags: ['!dev'],
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const localeRenders = renderCounter();

const leftToRight = 'Left to right';

const LocalizedText = memo(function LocalizedText(): ReactElement {
  const { direction } = useLocaleContext();

  return <Text>{direction === 'rtl' ? 'Right to left' : leftToRight}</Text>;
});

function LocaleWithStreamingText(): ReactElement {
  const [appended, setAppended] = useState(false);
  const [locale, setLocale] = useState<string>();
  const language = { lang: locale };

  return (
    <Profiler id={localeRenders.id} onRender={localeRenders.onRender}>
      <button onClick={() => setAppended(true)}>Append text</button>
      <button onClick={() => setLocale('ar')}>Change locale</button>
      <Text {...language} keepLocaleOnAppend>
        <LocalizedText />
        {appended ? 'First second' : 'First'}
      </Text>
    </Profiler>
  );
}

export const StreamingTextKeepsLocaleStable: Story = {
  render: () => <LocaleWithStreamingText />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText(leftToRight)).toBeVisible();

    const appended = await localeRenders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: 'Append text' }),
      );
      await expect(canvas.getByText('First second')).toBeVisible();
    });

    await expect(appended.LocalizedText?.updates.length ?? 0).toBe(0);
  },
};

export const ChangingLocaleUpdatesLocalizedText: Story = {
  render: () => <LocaleWithStreamingText />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await expect(canvas.getByText(leftToRight)).toBeVisible();

    const changed = await localeRenders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: 'Change locale' }),
      );
      await expect(canvas.getByText('Right to left')).toBeVisible();
    });

    await expect(changed.LocalizedText?.updates).toHaveLength(1);
  },
};

export const TypographyPreservesHeadingSemantics: Story = {
  render: () => (
    <Text role="title" accessibilityRole="heading" aria-level={2}>
      Typography heading
    </Text>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Typography heading', level: 2 }),
    ).toBeVisible();
  },
};

export const TypographyDoesNotCreateHeadings: Story = {
  render: () => (
    <>
      <Text role="title">Context usage</Text>
      <Text role={'heading'}>Column label</Text>
    </>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Context usage')).toBeVisible();
    await expect(canvas.getByText('Column label')).toBeVisible();
    await expect(canvas.queryAllByRole('heading')).toHaveLength(0);
  },
};

const manyLines = Array.from({ length: 200 }, (_, index) => `Line ${index}`);

function MountedLines(): ReactElement {
  const [shown, show] = useState(false);

  return (
    <>
      <button onClick={() => show(!shown)}>Toggle lines</button>
      {shown && manyLines.map((line) => <Text key={line}>{line}</Text>)}
    </>
  );
}

/*
 * A long diff is hundreds of Texts. Each listening to Dimensions on its own made unmounting them cost a long frame,
 * since React Native Web drops a listener by filtering all of them.
 */
export const ManyTextsAddAtMostOneDimensionsListener: Story = {
  render: () => <MountedLines />,
  play: async ({ canvas, userEvent }) => {
    const listen = spyOn(Dimensions, 'addEventListener');

    try {
      const toggle = canvas.getByRole('button', { name: 'Toggle lines' });
      await userEvent.click(toggle);
      await expect(await canvas.findByText('Line 199')).toBeVisible();
      await userEvent.click(toggle);
      await expect(canvas.queryByText('Line 199')).toBeNull();
      await expect(listen.mock.calls.length).toBeLessThanOrEqual(1);
    } finally {
      listen.mockRestore();
    }
  },
};
