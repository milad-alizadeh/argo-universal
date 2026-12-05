import type { ReactElement } from 'react';
import { View } from 'react-native';
import { Pressable, contentActionClass } from '#primitives/actions/pressable';
import { Text } from '#primitives/content/text';
import { List } from '#primitives/lists/list';
import { ListItem } from '#primitives/lists/list-item';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from './dialog/dialog';
import { Menu } from './menu';
import { Popover, PopoverContent, PopoverTrigger } from './popover';

type Overlay = 'menu' | 'popover' | 'dialog';

type OverlayListProps = {
  overlay: Overlay;
  long?: boolean;
};

const shortRows = ['First row', 'Second row', 'Third row'];

const longRows = Array.from({ length: 36 }, (_, index) => `Row ${index + 1}`);

const headers = [0, 15];

const noAction = (): void => {};

function row(label: string, index: number): ReactElement {
  if (headers.includes(index))
    return (
      <Text role="heading" accessibilityRole="heading" aria-level={2}>
        {label}
      </Text>
    );

  return <ListItem title={label} onPress={noAction} />;
}

function OverlayRows({ long }: Pick<OverlayListProps, 'long'>): ReactElement {
  return (
    <List
      appearance="plain"
      items={long ? longRows : shortRows}
      renderItem={(label, index) =>
        long ? row(label, index) : <ListItem title={label} onPress={noAction} />
      }
      maxHeight={240}
      stickyHeaderIndices={long ? headers : undefined}
    />
  );
}

const trigger = (
  <Pressable role="button" className={contentActionClass({})}>
    <Text>Open rows</Text>
  </Pressable>
);

function Overlay({ overlay, long }: OverlayListProps): ReactElement {
  if (overlay === 'menu')
    return (
      <Menu
        accessibilityLabel="Open rows"
        trigger={trigger}
        actions={(long ? longRows : shortRows).map((label) => ({
          label,
          onPress: noAction,
        }))}
      />
    );

  if (overlay === 'dialog')
    return (
      <Dialog>
        <DialogTrigger>{trigger}</DialogTrigger>
        <DialogContent>
          <DialogTitle>Rows</DialogTitle>
          <OverlayRows long={long} />
        </DialogContent>
      </Dialog>
    );

  return (
    <Popover>
      <PopoverTrigger>{trigger}</PopoverTrigger>
      <PopoverContent accessibilityLabel="Rows" list>
        <OverlayRows long={long} />
      </PopoverContent>
    </Popover>
  );
}

export function OverlayListPreview(props: OverlayListProps): ReactElement {
  return (
    <View className="items-start p-12">
      <Overlay {...props} />
    </View>
  );
}
