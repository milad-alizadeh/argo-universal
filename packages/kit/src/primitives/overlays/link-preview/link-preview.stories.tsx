import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement, ReactNode } from 'react';
import { Platform, View } from 'react-native';
import { Link } from '#primitives/content/link';
import { Text } from '#primitives/content/text';
import { LinkPreviewCard } from './link-preview-card';
import {
  commitLinkPreviewCard,
  issueLinkPreviewCard,
  closedIssueLinkPreviewCard,
  pullRequestLinkPreviewCard,
  webLinkPreviewCard,
  webWithImageLinkPreviewCard,
} from './link-preview-card-fixtures';
import {
  LinkPreviewContext,
  type LinkPreviewContentProps,
} from './link-preview-context';
import { gitStateMark } from './link-preview-git';

const source = {
  Content: ({ children }: LinkPreviewContentProps): ReactNode =>
    children(<LinkPreviewCard data={webLinkPreviewCard.data} />),
};

/*
 * LinkPreviewCard declares one prop, `data`, an opaque preview the Server adapter resolves; the kind
 * it carries is the branch, so each kind is its own story. The card draws in the floating surface the
 * overlay raises it in.
 */
const meta = {
  title: 'Design System/Primitives/Overlays/LinkPreview',
  component: LinkPreviewCard,
  args: webLinkPreviewCard,
  argTypes: { data: { control: false } },
  render: (args): ReactElement => (
    <WebOnly>
      <View className="w-80 overflow-hidden rounded-2xl bg-card shadow-card">
        <LinkPreviewCard {...args} />
      </View>
    </WebOnly>
  ),
} satisfies Meta<typeof LinkPreviewCard>;

export default meta;

type Story = StoryObj<typeof meta>;

// The hover itself, which the overlay owns: the card arrives from the App's source.
export const Hover: Story = {
  render: (): ReactElement => (
    <WebOnly>
      <LinkPreviewContext value={source}>
        <Link href="https://example.com/guide" label="the migration guide" />
      </LinkPreviewContext>
    </WebOnly>
  ),
};

const states = ['open', 'draft', 'merged', 'closed'] as const;

const issueHref = 'https://example.com/issues/42';

const issueStoryHref = 'https://example.com/issue/0';

const pullHref = (index: number): string => `https://example.com/pull/${index}`;

const noop = (): void => {};

const markedSource = {
  marks: {
    of: new Map([
      [issueStoryHref, gitStateMark({ kind: 'issue', state: 'open' })],
      ...states.map(
        (state, index) =>
          [
            pullHref(index),
            gitStateMark({ kind: 'pullRequest', state }),
          ] as const,
      ),
    ]),
    track: noop,
  },
};

// A pull request link draws its state before the text, and its label in the state's tone, so it reads without a hover.
export const StateMark: Story = {
  render: (): ReactElement => (
    <WebOnly>
      <LinkPreviewContext value={markedSource}>
        <View className="gap-2">
          <Text role="body">
            The issue is <Link href={issueStoryHref} label="Issue #1" />.
          </Text>
          {states.map((state, index) => (
            <Text key={state} role="body">
              The {state} change is{' '}
              <Link href={pullHref(index)} label={`PR #${index + 1}`} />.
            </Text>
          ))}
        </View>
      </LinkPreviewContext>
    </WebOnly>
  ),
};

function issueLink(state: 'open' | 'closed'): Story {
  const issueSource = {
    marks: {
      of: new Map([[issueHref, gitStateMark({ kind: 'issue', state })]]),
      track: noop,
    },
  };

  return {
    render: (): ReactElement => (
      <WebOnly>
        <LinkPreviewContext value={issueSource}>
          <Text role="body">
            The {state} issue is{' '}
            <Link href={issueHref} label="example/app#42" />.
          </Text>
        </LinkPreviewContext>
      </WebOnly>
    ),
  };
}

export const OpenIssueLink: Story = issueLink('open');

export const ClosedIssueLink: Story = issueLink('closed');

export const NoPreview: Story = {
  parameters: {
    docs: {
      description: { story: 'A link with no source hovers as a plain link.' },
    },
  },
  render: (): ReactElement => (
    <WebOnly>
      <Link href="https://example.com/missing" label="the build log" />
    </WebOnly>
  ),
};

export const Web: Story = { args: webLinkPreviewCard };

export const WebWithImage: Story = { args: webWithImageLinkPreviewCard };

export const Issue: Story = { args: issueLinkPreviewCard };

export const ClosedIssue: Story = { args: closedIssueLinkPreviewCard };

export const PullRequest: Story = { args: pullRequestLinkPreviewCard };

export const Commit: Story = { args: commitLinkPreviewCard };

function WebOnly({ children }: { children: ReactNode }): ReactNode {
  if (Platform.OS !== 'web') return <Text>Link previews are web only.</Text>;

  return children;
}
