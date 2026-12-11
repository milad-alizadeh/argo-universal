import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { kitArgTypes } from '#kit/kit-arg-types';
import { List } from '../list';
import {
  cardsList,
  collapsibleList,
  compactList,
  groupedItemsList,
  groupedList,
  plainList,
} from './list-fixtures';
import { nestedList, nestedRegularList } from './list-nested-fixtures';

const meta = {
  title: 'Design System/Primitives/Lists/List',
  component: List,
  argTypes: kitArgTypes('List'),
} satisfies Meta<typeof List>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Plain: Story = { args: plainList };

export const Cards: Story = { args: cardsList };

export const Grouped: Story = {
  args: groupedList,
  parameters: { screenPreview: true },
};

export const GroupedItems: Story = {
  args: groupedItemsList,
  parameters: { screenPreview: true },
};

// Each row one line on a wide window; phones draw regular rows.
export const Compact: Story = {
  args: compactList,
  parameters: { screenPreview: true },
};

// Sections that fold their rows under their titles, as the Sessions list's Projects do.
export const Collapsible: Story = {
  args: collapsibleList,
  parameters: { screenPreview: true },
};

// Child ListItems under their parents, in the tree lane: rails from parents, rails beside children, an elbow on a last child.
export const Nested: Story = {
  args: nestedList,
  parameters: { screenPreview: true },
};

// The same tree in regular rows: the lane runs each row's full height.
export const NestedRegular: Story = {
  args: nestedRegularList,
  parameters: { screenPreview: true },
};
