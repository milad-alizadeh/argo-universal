import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import * as React from 'react';
import { View } from 'react-native';
import { ChangesFiles } from './changes-files';
import {
  addedImage,
  halfReadImage,
  binaryFile,
  deletedFiles,
  loadingDiffs,
  manyFiles,
  modifiedImage,
  removedImage,
  renamedFile,
  svgImage,
  undecodableImage,
  unreadableImage,
} from './changes-files-fixtures';

const meta = {
  title: 'Changes/ChangesFiles',
  component: ChangesFiles,
  decorators: [
    (Story): React.JSX.Element => (
      <View className="h-128 w-full">
        <Story />
      </View>
    ),
  ],
  argTypes: {
    comparison: { control: false },
    branches: { control: false },
    files: { control: false },
    diffs: { control: false },
    viewed: { control: false },
    onComparisonChange: { control: false },
    onLoadDiff: { control: false },
    onViewedChange: { control: false },
    images: { control: false },
  },
  args: renamedFile,
} satisfies Meta<typeof ChangesFiles>;

export default meta;

type Story = StoryObj<typeof meta>;

// A moved file's header reads where it was, then where it is.
export const RenamedFile: Story = {};

// A binary file says it cannot be previewed, not that it has no lines.
export const BinaryFile: Story = { args: binaryFile };

// A deleted file is marked Deleted in its header, and its body says so when it has no lines to show.
export const DeletedFiles: Story = { args: deletedFiles };

// One spinner at the end of the list says diffs are coming, however many files wait for one.
export const LoadingDiffs: Story = { args: loadingDiffs };

// Each file's header sticks to the top while its diff scrolls under it, then the next header pushes it off.
export const ManyFiles: Story = {
  args: manyFiles,
  render: (args) => <InteractiveFiles {...args} />,
};

function InteractiveFiles(
  props: React.ComponentProps<typeof ChangesFiles>,
): React.JSX.Element {
  const [viewed, update] = React.useState(props.viewed);

  const onViewedChange = React.useCallback((path: string, value: boolean) => {
    update((current) =>
      value ? [...current, path] : current.filter((item) => item !== path),
    );
  }, []);

  return (
    <ChangesFiles {...props} viewed={viewed} onViewedChange={onViewedChange} />
  );
}

function CollapsedChangesDemo(): React.JSX.Element {
  const allPaths = manyFiles.files.map((file) => file.path);
  const [folded, setFolded] = React.useState<string[]>(allPaths);
  const [loaded, setLoaded] = React.useState<Record<string, boolean>>({});
  const timers = React.useRef<ReturnType<typeof setTimeout>[]>([]);

  React.useEffect(
    () => (): void => {
      for (const timer of timers.current) clearTimeout(timer);
    },
    [],
  );

  const diffs = Object.fromEntries(
    Object.entries(manyFiles.diffs).map(([path, diff]) => [
      path,
      loaded[path] ? diff : { pages: [], loading: true },
    ]),
  );

  return (
    <InteractiveFiles
      {...manyFiles}
      viewed={allPaths}
      folded={folded}
      diffs={diffs}
      onOpenChange={(path, open): void => {
        setFolded((current) =>
          open ? current.filter((item) => item !== path) : [...current, path],
        );

        if (open && !loaded[path]) {
          timers.current.push(
            setTimeout(() => {
              setLoaded((current) => ({ ...current, [path]: true }));
            }, 250),
          );
        }
      }}
    />
  );
}

// Viewed files start collapsed and keep their row in place while their diff loads on expand.
export const CollapsedFiles: Story = {
  render: () => <CollapsedChangesDemo />,
};

// A modified image: the old side under the Comparison's name, the new under the Checkout, each with its sizes.
export const ModifiedImage: Story = { args: modifiedImage };

// An added image shows only its new side.
export const AddedImage: Story = { args: addedImage };

// A removed image shows only its old side.
export const RemovedImage: Story = { args: removedImage };

// An SVG is drawn, with a switch to its lines in its header; against uncommitted work its old side is the last commit.
export const SvgImage: Story = { args: svgImage };

// An image the Server would not read keeps the binary file's row.
export const UnreadableImage: Story = { args: unreadableImage };

// An image the Device cannot decode keeps the binary file's row.
export const UndecodableImage: Story = { args: undecodableImage };

// A modified image missing one side keeps the binary file's row, rather than read as added or removed.
export const HalfReadImage: Story = { args: halfReadImage };
