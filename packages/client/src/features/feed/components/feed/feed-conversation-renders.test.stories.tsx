import type { ConversationPartial } from '@repo/contracts';
import { renderCounter } from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, Profiler, useState } from 'react';
import { Button } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { personSaid, voiceSaid } from '../transcript/transcript-fixtures';
import { Feed } from './feed';
import { feedScrollId, scrolledToEnd, settleWait } from './feed-reader.mocks';
import { feedArgs } from './paged-feed.mocks';

const meta = {
  title: 'Tests/Feed/ConversationRenders',
  component: Feed,
  parameters: { screenPreview: true },
  args: feedArgs,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

const history = [personSaid.item];

const person: ConversationPartial = {
  speaker: 'person',
  id: 'held',
  rowId: 'held-person',
  text: 'Please check it again',
};

const voice: ConversationPartial = {
  speaker: 'voice',
  id: voiceSaid.item.row.messageId,
  rowId: voiceSaid.item.row.id,
  text: 'The release',
};

const continued = 'The release checks are ready';

const sendUpdateLabel = 'Send update';

const renders = renderCounter();

function SpeakingFeed({ repeat = false }: { repeat?: boolean }): JSX.Element {
  const [sent, setSent] = useState(false);

  const text = sent && !repeat ? continued : voice.text;

  const partials = [{ ...person }, { ...voice, text }];

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <Button
        title={sent ? 'Sent' : sendUpdateLabel}
        onPress={() => setSent(true)}
      />
      <Feed
        {...feedArgs}
        sessionId="session-1"
        items={history}
        partials={partials}
      />
    </Profiler>
  );
}

export const OnlyTheChangingPartialRenders: Story = {
  render: () => <SpeakingFeed />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await settleLayout('phone');
    await canvas.findByText(person.text);
    await canvas.findByText(voice.text);

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: sendUpdateLabel }),
      );
      await canvas.findByText(
        (_text, element) =>
          element?.getAttribute('data-testid') === 'feed-column' &&
          element.textContent === continued,
      );
    });

    await expect(counts.FeedRow?.updates).toMatchObject([
      { entry: { row: { id: voice.rowId } } },
    ]);
  },
};

export const RepeatedPartialSkipsTheFeedList: Story = {
  render: () => <SpeakingFeed repeat />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await settleLayout('phone');
    await canvas.findByText(voice.text);

    const repeated = await renders.during(canvasElement, async () => {
      await userEvent.click(
        canvas.getByRole('button', { name: sendUpdateLabel }),
      );
      await canvas.findByRole('button', { name: 'Sent' });
    });

    await expect(repeated.FeedList).toBeUndefined();
    await expect(repeated.FeedRow).toBeUndefined();
  },
};

const speechHistory = Array.from({ length: 30 }, (_, index) => ({
  ...personSaid.item,
  row: {
    ...personSaid.item.row,
    id: 'history-' + index,
    position: index + 1,
    revision: index + 1,
  },
}));

function GrowingSpeech(): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const text = expanded ? (continued + '. ').repeat(4) : voice.text;

  return (
    <>
      <Button title="Expand speech" onPress={() => setExpanded(true)} />
      <Feed
        {...feedArgs}
        sessionId="conversation-motion"
        conversationActive
        items={speechHistory}
        partials={[{ ...voice, text }]}
      />
    </>
  );
}

export const FollowsGrowingSpeechThroughIntermediateOffsets: Story = {
  play: async ({ mount, userEvent }) => {
    await settleLayout('phone');
    const canvas = await mount(<GrowingSpeech />);
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true), settleWait);
    const start = scroll.scrollTop;
    const offsets = new Set<number>();
    let frame = 0;

    function sample(): void {
      offsets.add(scroll.scrollTop);
      frame = requestAnimationFrame(sample);
    }

    frame = requestAnimationFrame(sample);

    try {
      await userEvent.click(
        canvas.getByRole('button', { name: 'Expand speech' }),
      );
      await waitFor(async () => {
        await expect(scroll.scrollTop).toBeGreaterThan(start);
        await expect(scrolledToEnd(scroll)).toBe(true);
      }, settleWait);
    } finally {
      cancelAnimationFrame(frame);
    }

    const end = scroll.scrollTop;

    const intermediate = [...offsets].filter(
      (offset) => offset > start + 1 && offset < end - 2,
    );

    await expect(intermediate.length).toBeGreaterThan(0);
  },
};
