import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { Sheet, useSheet } from '@repo/kit/primitives/overlays/sheet';
import type { ReactElement } from 'react';
import { useAfterClose } from '../../hooks/use-after-close';
import { useComposerOverlay } from '../../hooks/use-composer-overlay';
import {
  configurationLabel,
  isDangerous,
  selectedChoice,
  selection,
} from '../composer-configuration/configuration-values';
import { ModeContents } from '../composer-configuration/mode-choices';
import { usePendingChoices } from '../composer-configuration/use-pending-choices';
import { screenShareChoice } from './composer-attach-choices';
import { composerFieldControlSize } from './composer-control-sizes';
import {
  slashCommandsChoice,
  type AttachChoice,
} from './composer-slash-commands-choice';
import type { AttachLayout } from './composer-toolbar-types';

const permissionPage = 'mode';

const composerActionsButton = {
  icon: 'add',
  variant: 'secondary',
  size: 'sm',
  inset: true,
  accessibilityLabel: 'Composer actions',
} as const;

export function ComposerActionsSheet(
  layout: AttachLayout & { conversation?: boolean },
): ReactElement {
  const [open, setOpen] = useComposerOverlay(layout.inactive);
  const after = useAfterClose(setOpen);
  const configuration = layout.props.configuration;
  const mode = configuration && selection(configuration, 'mode');
  const current = configuration && selectedChoice(configuration, 'mode');

  const permission = mode
    ? {
        value: configurationLabel(current?.name ?? ''),
        unrestricted: isDangerous(current),
      }
    : undefined;

  const { choose } = usePendingChoices(configuration);

  return (
    <Sheet
      label="Composer"
      open={open}
      onOpenChange={after.onOpenChange}
      onClosed={after.closed}
      contentScrolls
      detents={['medium', 'large']}
      trigger={
        <ComposerActionsTrigger
          inactive={layout.inactive}
          conversation={layout.conversation}
        />
      }
    >
      <Sheet.Screen name="actions" title="Composer">
        <ActionGroups
          layout={layout}
          close={after.close}
          permission={permission}
        />
      </Sheet.Screen>
      {configuration && mode ? (
        <Sheet.Screen name={permissionPage} title="Mode">
          <ModeContents
            configuration={{ ...configuration, onConfigChange: choose }}
            mode={mode}
            close={after.close}
          />
        </Sheet.Screen>
      ) : null}
    </Sheet>
  );
}

function ComposerActionsTrigger(props: {
  inactive: boolean;
  conversation?: boolean;
  onPress?: () => void;
}): ReactElement {
  return (
    <IconButton
      {...composerActionsButton}
      accessibilityLabel={
        props.conversation ? 'Attach' : composerActionsButton.accessibilityLabel
      }
      insetCircle={
        props.conversation
          ? {
              ...composerFieldControlSize,
              material: 'plain',
            }
          : undefined
      }
      disabled={props.inactive}
      onPress={props.onPress}
    />
  );
}

interface ActionGroupsProps {
  layout: AttachLayout;
  close: ReturnType<typeof useAfterClose>['close'];
  permission: PermissionLinkProps | undefined;
}

function ActionGroups({
  layout,
  close,
  permission,
}: ActionGroupsProps): ReactElement {
  const { props } = layout;
  const commands = slashCommandsChoice(layout);

  return (
    <FieldGroup>
      <AttachSection layout={layout} close={close} />
      {permission !== undefined && (
        <FieldGroup.Section>
          <PermissionLink {...permission} />
        </FieldGroup.Section>
      )}
      <FieldGroup.Section>
        <Action
          title={commands.label}
          icon={commands.icon}
          run={commands.onPress}
          close={close}
        />
        {layout.wide && (
          <Action
            title="Goal"
            icon="goal"
            run={props.onCreateGoal}
            close={close}
          />
        )}
      </FieldGroup.Section>
      <ScreenShareSection layout={layout} close={close} />
    </FieldGroup>
  );
}

function AttachSection({
  layout,
  close,
}: Omit<ActionGroupsProps, 'permission'>): ReactElement {
  const { props } = layout;

  return (
    <FieldGroup.Section>
      <Action
        title="Camera"
        icon="camera"
        run={props.onAttachCamera}
        close={close}
      />
      <Action
        title="Add files"
        icon="folder"
        run={
          props.onAttachFiles ??
          (layout.wide ? props.onAttachImages : undefined)
        }
        close={close}
      />
      <Action
        title="Photos"
        icon="photos"
        run={props.onAttachImages}
        close={close}
      />
    </FieldGroup.Section>
  );
}

function Action({
  title,
  icon,
  run,
  close,
}: {
  title: string;
  icon: AttachChoice['icon'];
  run?: () => void;
  close: ActionGroupsProps['close'];
}): ReactElement {
  return (
    <FieldGroup.Link
      title={title}
      leading={icon}
      action
      disabled={!run}
      onPress={() => close(run)}
    />
  );
}

// Where the Device can share its screen: the system asks each time a share starts, and the same row stops it.
function ScreenShareSection({
  layout,
  close,
}: Omit<ActionGroupsProps, 'permission'>): ReactElement | null {
  const [choice] = screenShareChoice(layout.props);

  if (!choice) return null;

  return (
    <FieldGroup.Section>
      <FieldGroup.Link
        title={choice.label}
        leading={choice.icon}
        action
        onPress={() => close(choice.onPress)}
      />
    </FieldGroup.Section>
  );
}

interface PermissionLinkProps {
  value: string;
  unrestricted: boolean;
}

function PermissionLink({
  value,
  unrestricted,
}: PermissionLinkProps): ReactElement {
  const sheet = useSheet();

  return (
    <FieldGroup.Link
      title="Permission"
      leading="rules"
      value={value}
      status={
        unrestricted
          ? { label: 'Unrestricted access', tone: 'danger' }
          : undefined
      }
      onPress={() => sheet.push(permissionPage)}
    />
  );
}
