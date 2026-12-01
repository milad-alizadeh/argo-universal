import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type ReactElement, useEffect, useState } from 'react';
import { Feed, type FeedProps } from './feed';
import {
  loadingEarlier,
  openingAppend,
  subagentActions,
} from './feed-fixtures';
import { feedArgs } from './paged-feed.mocks';

const meta = {
  title: 'Feed/Feed',
  parameters: { screenPreview: true },
  render: (args): ReactElement => <Feed {...args} />,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LoadingEarlier: Story = { args: loadingEarlier };

export const SubagentActions: Story = {
  args: { ...subagentActions, onOpenSubagent: () => {} },
};

function FeedWithOpeningAppend(args: FeedProps): ReactElement {
  const [hasAppended, setHasAppended] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setHasAppended(true));

    return (): void => cancelAnimationFrame(frame);
  }, []);

  return <Feed {...args} items={hasAppended ? args.items : feedArgs.items} />;
}

export const OpeningAppend: Story = {
  args: openingAppend,
  render: (args): ReactElement => <FeedWithOpeningAppend {...args} />,
};
