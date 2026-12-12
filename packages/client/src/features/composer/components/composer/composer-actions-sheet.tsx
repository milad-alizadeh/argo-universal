import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { Sheet, useSheet } from '@repo/kit/primitives/overlays/sheet';
import type { ComponentProps, ReactElement } from 'react';
import { useAfterClose } from '../../hooks/use-after-close';
import { useComposerOverlay } from '../../hooks/use-composer-overlay';
import type { ComposerContext } from '../../utils/status';
import {
  agentModelLabel,
  nothingToConfigure,
} from '../composer-configuration/agent-model-control';
import { AgentModelPage } from '../composer-configuration/agent-model-sheet';
import { useCommitEffortFallback } from '../composer-configuration/configuration-effects';
import type { ComposerConfigurationProps } from '../composer-configuration/configuration-types';
import {
  configurationLabel,
  isDangerous,
  selectedChoice,
  selection,
} from '../composer-configuration/configuration-values';
import { ModeContents } from '../composer-configuration/mode-choices';
import { useOptimisticConfig } from '../composer-configuration/use-optimistic-config';
import { usePendingChoices } from '../composer-configuration/use-pending-choices';
import { screenShareChoice } from './composer-attach-choices';
import { composerFieldControlSize } from './composer-control-sizes';
import type { AttachChoice } from './composer-slash-commands-choice';
import type { AttachLayout } from './composer-toolbar-types';

const permissionPage = 'mode';

const agentsPage = 'agents';

const agentsTitle = 'Agents and Models';

type ActionsSheetLayout = AttachLayout & {
  conversation?: boolean;
  context?: ComposerContext;
};

const composerActionsButton = {
  icon: 'add',
  variant: 'secondary',
  size: 'sm',
  inset: true,
  accessibilityLabel: 'Composer actions',
} as const;

/*
 * The phone's plus button: Add (Camera, Files, Photos and Share screen), then Agents and Models and Permission, each
 * opening its page on the sheet's own stack, so the Agent, its model and their options are chosen without a second sheet.
 */
export function ComposerActionsSheet(layout: ActionsSheetLayout): ReactElement {
  const [open, setOpen] = useComposerOverlay(layout.inactive);
  const after = useAfterClose(setOpen);
  const configuration = layout.props.configuration;
  const { agents, mode, permission } = sheetPages(configuration);
  const { choose } = usePendingChoices(configuration);

  useCommitEffortFallback(configuration);

  return (
    <Sheet
      label="Composer"
      open={open}
      onOpenChange={after.onOpenChange}
      onClosed={after.closed}
      contentScrolls
      detents={['medium', 'large']}
      trigger={<ComposerActionsTrigger {...layout} />}
    >
      <Sheet.Screen name="actions" title="Composer">
        <ActionGroups
          layout={layout}
          close={after.close}
          permission={permission}
          agents={agents && agentModelLabel(agents)}
        />
      </Sheet.Screen>
      {agents ? (
        <Sheet.Screen name={agentsPage} title={agentsTitle}>
          <AgentsAndModels
            configuration={agents}
            context={layout.context}
            close={after.close}
          />
        </Sheet.Screen>
      ) : null}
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

// What the sheet's pages show: Agents and Models where there is an Agent or a model to choose, and the Permission.
interface SheetPages {
  agents: ComposerConfigurationProps | undefined;
  mode: ReturnType<typeof selection> | undefined;
  permission: PermissionLinkProps | undefined;
}

function sheetPages(
  configuration: ComposerConfigurationProps | undefined,
): SheetPages {
  if (!configuration)
    return { agents: undefined, mode: undefined, permission: undefined };

  const mode = selection(configuration, 'mode');
  const current = selectedChoice(configuration, 'mode');

  return {
    agents: nothingToConfigure(configuration) ? undefined : configuration,
    mode,
    permission: mode && {
      value: configurationLabel(current?.name ?? ''),
      unrestricted: isDangerous(current),
    },
  };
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
  // The chosen model or Agent, where there is an Agent or a model to choose.
  agents: string | undefined;
}

function ActionGroups({
  layout,
  close,
  permission,
  agents,
}: ActionGroupsProps): ReactElement {
  return (
    <FieldGroup>
      <AddSection layout={layout} close={close} />
      {agents !== undefined && (
        <FieldGroup.Section>
          <PageLink
            title={agentsTitle}
            leading="agent"
            value={agents}
            page={agentsPage}
          />
        </FieldGroup.Section>
      )}
      {permission !== undefined && (
        <FieldGroup.Section>
          <PermissionLink {...permission} />
        </FieldGroup.Section>
      )}
      {layout.wide && (
        <FieldGroup.Section>
          <Action
            title="Goal"
            icon="goal"
            run={layout.props.onCreateGoal}
            close={close}
          />
        </FieldGroup.Section>
      )}
    </FieldGroup>
  );
}

type SectionProps = Pick<ActionGroupsProps, 'layout' | 'close'>;

// What a message can carry: the camera, files and photos, and the screen where the Device can share it.
function AddSection({ layout, close }: SectionProps): ReactElement {
  const { props } = layout;
  const [share] = screenShareChoice(props);

  return (
    <FieldGroup.Section title="Add">
      <Action
        title="Camera"
        icon="camera"
        run={props.onAttachCamera}
        close={close}
      />
      <Action
        title="Files"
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
      {share && (
        <Action
          title={share.label}
          icon={share.icon}
          run={share.onPress}
          close={close}
        />
      )}
    </FieldGroup.Section>
  );
}

// The Agent, its model and their options, as Configure shows them, with their choices pushed beside on this sheet.
function AgentsAndModels({
  configuration,
  context,
  close,
}: {
  configuration: ComposerConfigurationProps;
  context: ComposerContext | undefined;
  close: ActionGroupsProps['close'];
}): ReactElement {
  const shown = useOptimisticConfig(configuration);

  return (
    <AgentModelPage configuration={shown} context={context} close={close} />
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

interface PermissionLinkProps {
  value: string;
  unrestricted: boolean;
}

function PermissionLink({
  value,
  unrestricted,
}: PermissionLinkProps): ReactElement {
  return (
    <PageLink
      title="Permission"
      leading="rules"
      value={value}
      page={permissionPage}
      status={
        unrestricted
          ? { label: 'Unrestricted access', tone: 'danger' }
          : undefined
      }
    />
  );
}

type LinkProps = ComponentProps<typeof FieldGroup.Link>;

// A row that opens one of this sheet's pages.
function PageLink({
  page,
  ...row
}: Pick<LinkProps, 'title' | 'leading' | 'value' | 'status'> & {
  page: string;
}): ReactElement {
  const sheet = useSheet();

  return <FieldGroup.Link {...row} onPress={() => sheet.push(page)} />;
}
