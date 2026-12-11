import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect, fn } from 'storybook/test';
import { pressTarget } from '#mocks/press-target';
import { settleLayout } from '#mocks/story-layout';
import { ListItem } from '#primitives/lists/list-item';
import { List } from '../list';
import { nestedList, nestedRegularList } from './list-nested-fixtures';

const meta = {
  title: 'Tests/Design System/Primitives/Lists/List/Nested',
  component: List,
  parameters: { screenPreview: true },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

// The fixture's row titles.
const [parent, child, grandchild, withoutChildren, onlyChild] = [
  'Parent item',
  'Child item',
  'Grandchild item',
  'Item without children',
  'Its only child',
];

const children = [child, 'Selected child item', 'Last child item'];

async function expectShown(canvas: Canvas, titles: string[]): Promise<void> {
  for (const title of titles)
    await expect(await canvas.findByText(title)).toBeVisible();
}

// A parent never folds: no button reports an open or folded state.
async function expectNoFold(canvas: Canvas): Promise<void> {
  await expect(
    canvas.queryAllByRole('button', { expanded: true }),
  ).toHaveLength(0);
  await expect(
    canvas.queryAllByRole('button', { expanded: false }),
  ).toHaveLength(0);
}

// A wide window draws every child under its parent, at every level, with nothing to fold.
export const AlwaysOpenWide: Story = {
  args: nestedList,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expectShown(canvas, [
      parent,
      ...children,
      grandchild,
      withoutChildren,
      onlyChild,
    ]);
    await expectNoFold(canvas);
  },
};

export const AlwaysOpenInARegularList: Story = {
  args: nestedRegularList,
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expectShown(canvas, [...children, grandchild, onlyChild]);
    await expectNoFold(canvas);
  },
};

const pressParent = fn();

const pressChild = fn();

// A parent and its child, each with a press of its own.
const pressedRows = (): React.JSX.Element => (
  <List appearance="plain" density="compact">
    <ListItem key="parent" title={parent} onPress={pressParent}>
      <ListItem key="child" title={child} onPress={pressChild} />
    </ListItem>
  </List>
);

interface Point {
  x: number;
  y: number;
}

// The middle of an element, where a tap lands.
const middle = (element: Element): Point => {
  const box = element.getBoundingClientRect();

  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

// What a tap reaches at a point.
function tapAt(x: number, y: number): Element {
  const target = document.elementFromPoint(x, y);

  if (!target) throw new Error('Nothing at the point to press');

  return target;
}

// Pressing a parent's row presses the row and keeps its children.
export const RowPressKeepsChildren: Story = {
  render: () => pressedRows(),
  play: async ({ canvas, userEvent }) => {
    pressParent.mockClear();
    await settleLayout('wide');
    await userEvent.click(pressTarget(await canvas.findByText(parent)));

    await expect(pressParent).toHaveBeenCalledOnce();
    await expectShown(canvas, [child]);
  },
};

// A child's rail, in the lane before its parent's title, presses the child's row rather than taking the press.
export const RailPressesItsRow: Story = {
  render: () => pressedRows(),
  play: async ({ canvas, canvasElement, userEvent }) => {
    pressChild.mockClear();
    await settleLayout('wide');

    const title = (await canvas.findByText(parent)).getBoundingClientRect();
    const row = middle(await canvas.findByText(child));

    const start = canvasElement.getBoundingClientRect().x;

    // Halfway between the List's start and the parent's title: the lane its children's rail runs down.
    await userEvent.click(tapAt((start + title.x) / 2, row.y));

    await expect(pressChild).toHaveBeenCalledOnce();
    await expectShown(canvas, [child]);
  },
};

// A phone width draws every child flat after its parent, with nothing to fold.
export const FlatOnPhone: Story = {
  args: nestedList,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    await expectShown(canvas, [...children, grandchild, onlyChild]);
    await expectNoFold(canvas);
  },
};

// Rows inside a Section nest as loose rows do.
export const OpenInASection: Story = {
  render: () => (
    <List appearance="grouped">
      <List.Section title="Section">
        <ListItem key="parent" title={parent}>
          <ListItem key="child" title={child} />
        </ListItem>
      </List.Section>
    </List>
  ),
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expectShown(canvas, [child]);
    await expectNoFold(canvas);
  },
};

const rows = [
  { id: 'one', title: parent, children: [child] },
  { id: 'two', title: withoutChildren, children: [] },
];

// A data List's rendered row draws its own children after it, always open.
export const OpensARenderedRow: Story = {
  render: () => (
    <List
      appearance="plain"
      items={rows}
      keyExtractor={(row) => row.id}
      renderItem={(row) => (
        <ListItem title={row.title}>
          {row.children.map((title) => (
            <ListItem key={title} title={title} />
          ))}
        </ListItem>
      )}
    />
  ),
  play: async ({ canvas }) => {
    await settleLayout('wide');
    await expectShown(canvas, [child, withoutChildren]);
    await expectNoFold(canvas);
  },
};
