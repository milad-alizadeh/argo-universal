import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { useState } from 'react';
import { View } from 'react-native';
import { kitArgTypes } from '#kit/kit-arg-types';
import { Button } from '#primitives/actions/button';
import { contentActionClass, Pressable } from '#primitives/actions/pressable';
import { Text } from '#primitives/content/text';
import { FieldGroup } from '#primitives/fields/field-group';
import { useCentresOverlays } from '#primitives/overlays/centred-overlay';
import {
  Dialog,
  DialogCancel,
  DialogContent,
  DialogFooter,
  DialogForm,
  DialogTrigger,
} from './dialog';

type Field = { id: string; label: string; defaultValue: string };

const profileFields: Field[] = [
  { id: 'name-1', label: 'Name', defaultValue: 'Pedro Duarte' },
  { id: 'username-1', label: 'Username', defaultValue: '@peduarte' },
];

/*
 * The heading, sections and footer are the form's named parts: on a phone its sections are one FieldGroup under
 * the heading, which scrolls when they outgrow the sheet, and its footer is pinned in the sheet.
 */
function ProfileDialog(): React.JSX.Element {
  const narrow = !useCentresOverlays();

  return (
    <Dialog>
      <DialogTrigger>
        <Pressable
          role="button"
          className={contentActionClass({ variant: 'outline' })}
        >
          <Text>{'Open Dialog'}</Text>
        </Pressable>
      </DialogTrigger>
      <DialogForm
        title="Edit profile"
        description="Make changes to your profile here. Click save when you're done."
        className="sm:max-w-106"
        footer={
          <DialogFooter>
            <DialogCancel label="Cancel" />
            <Button label="Save changes" fullWidth={narrow} />
          </DialogFooter>
        }
      >
        <FieldGroup.Section>
          {profileFields.map((field) => (
            <ProfileField key={field.id} {...field} />
          ))}
        </FieldGroup.Section>
      </DialogForm>
    </Dialog>
  );
}

const meta = {
  title: 'Design System/Primitives/Overlays/Dialog',
  component: Dialog,
  argTypes: kitArgTypes('Dialog'),
  tags: ['third-party'],
} satisfies Meta<typeof Dialog>;

export default meta;

type Story = StoryObj<typeof meta>;

// A dialog is a composition — trigger, header, fields, footer — so it keeps its own render.
export const Default: Story = {
  render: (): React.JSX.Element => <ProfileDialog />,
};

// `fit` hugs its content edge to edge, as an opened picture, with no padding of its own.
function PictureDialog(): React.JSX.Element {
  return (
    <Dialog>
      <DialogTrigger>
        <Pressable
          role="button"
          className={contentActionClass({ variant: 'outline' })}
        >
          <Text>{'Open picture'}</Text>
        </Pressable>
      </DialogTrigger>
      <DialogContent size="fit" accessibilityLabel="Picture">
        <View className="h-60 w-90 bg-muted" />
      </DialogContent>
    </Dialog>
  );
}

export const FitsContent: Story = {
  render: (): React.JSX.Element => <PictureDialog />,
};

function ProfileField({ label, defaultValue }: Field): React.JSX.Element {
  const [value, setValue] = useState(defaultValue);

  return (
    <FieldGroup.TextField title={label} value={value} onChangeText={setValue} />
  );
}
