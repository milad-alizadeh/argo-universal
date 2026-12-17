import { IconButton } from '@repo/kit/primitives/actions/icon-button';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { Sheet, useSheet } from '@repo/kit/primitives/overlays/sheet';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { useAfterClose } from '../../hooks/use-after-close';
import { useComposerOverlay } from '../../hooks/use-composer-overlay';
import { shortestWindowLimit } from '../../utils/shortest-window-limit';
import {
  usageNearlyFull,
  type ComposerContext,
  type ComposerStatusProps,
} from '../../utils/status';
import { nothingToConfigure } from '../composer-configuration/agent-model-control';
import { useAgentModelSections } from '../composer-configuration/agent-model-menu';
import { addingAfterClose } from '../composer-configuration/agent-model-sheet';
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
import { ContextField } from '../composer-status/context-field';
import { UsageSheetPage } from '../composer-status/usage-control';
import { screenShareChoice } from './composer-attach-choices';
import { composerFieldControlSize } from './composer-control-sizes';
import type { AttachChoice } from './composer-slash-commands-choice';
import type { AttachLayout } from './composer-toolbar-types';

const permissionPage = 'mode';

const usagePage = 'usage';

const agentsTitle = 'Agent and model';

type Usage = NonNullable<ComposerStatusProps['usage']>;

type ActionsSheetLayout = AttachLayout & {
  conversation?: boolean;
  context?: ComposerContext;
  usage?: Usage;
};

const composerActionsButton = {
  icon: 'add',
  variant: 'secondary',
  size: 'sm',
  inset: true,
  accessibilityLabel: 'Composer actions',
} as const;

/*
 * The phone's plus button: Add (Camera, Files, Photos and Share screen), then the Agent and model rows (the Agent,
 * Model, the Agent's other choices, Effort, its switches and Permission), then Context and usage. Their choices and
 * the Usage limits open as pages on the sheet's own stack, so nothing needs a second sheet. It holds enough to open
 * at full height.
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
      detents={['large']}
      trigger={<ComposerActionsTrigger {...layout} />}
    >
      <Sheet.Screen name="actions" title="Composer">
        {agents ? (
          <ConfiguredActionGroups
            configuration={agents}
            layout={layout}
            close={after.close}
            permission={permission}
          />
        ) : (
          <ActionGroups
            layout={layout}
            close={after.close}
            permission={permission}
            agents={[]}
          />
        )}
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
      {layout.usage ? (
        <Sheet.Screen name={usagePage} title="Usage">
          <UsageSheetPage usage={layout.usage} close={after.close} />
        </Sheet.Screen>
      ) : null}
    </Sheet>
  );
}

// What the sheet shows: the Agent and model rows where there is an Agent or a model to choose, and the Permission.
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
  layout: ActionsSheetLayout;
  close: ReturnType<typeof useAfterClose>['close'];
  permission: PermissionLinkProps | undefined;
  // The Agent and model sections, where there is an Agent or a model to choose.
  agents: ReactNode[];
  status?: ReactNode;
}

type ConfiguredProps = Omit<ActionGroupsProps, 'agents' | 'status'> & {
  configuration: ComposerConfigurationProps;
};

// Configure's sections need the Agent's settings, so they are read only where there are some.
function ConfiguredActionGroups({
  configuration,
  ...props
}: ConfiguredProps): ReactElement {
  const shown = useOptimisticConfig(configuration);

  const agents = useAgentModelSections(
    addingAfterClose(shown, props.close),
    agentsTitle,
    props.permission && (
      <PermissionLink key="permission" {...props.permission} />
    ),
  );

  // Permission is a row of the Agent and model section here, so it is not drawn again below.
  return (
    <ActionGroups
      {...props}
      permission={undefined}
      agents={agents}
      status={shown.status}
    />
  );
}

function ActionGroups({
  layout,
  close,
  permission,
  agents,
  status,
}: ActionGroupsProps): ReactElement {
  return (
    <>
      <FieldGroup>
        {addSection({ layout, close })}
        {agents}
        {permission !== undefined && (
          <FieldGroup.Section>
            <PermissionLink {...permission} />
          </FieldGroup.Section>
        )}
        {contextAndUsageSection({
          context: agents.length > 0 ? layout.context : undefined,
          usage: layout.usage,
          close,
        })}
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
      {status}
    </>
  );
}

type SectionProps = Pick<ActionGroupsProps, 'layout' | 'close'>;

/*
 * The Session's Context, where the Agent and model rows put it in this sheet, then the Usage row that opens the
 * limits. A call, as addSection is, so the FieldGroup finds the section.
 */
function contextAndUsageSection({
  context,
  usage,
  close,
}: Pick<ActionsSheetLayout, 'context' | 'usage'> &
  Pick<ActionGroupsProps, 'close'>): ReactElement | null {
  if (!context && !usage) return null;

  return (
    <FieldGroup.Section key="context" title={contextTitle(context, usage)}>
      {context && (
        <ContextField
          context={context}
          close={() => close()}
          labelled={false}
        />
      )}
      {usage && <UsageLink usage={usage} />}
    </FieldGroup.Section>
  );
}

// Without the Context card the section holds the Usage row alone, which names itself, so it takes no heading.
const contextTitle = (
  context: ComposerContext | undefined,
  usage: Usage | undefined,
): string | undefined => {
  if (!context) return undefined;

  return usage ? 'Context and usage' : 'Context';
};

/*
 * Usage, valued by the limit with the shortest window, its ring red as it nears the end. The page lists every
 * limit.
 */
function UsageLink({ usage }: { usage: Usage }): ReactElement | null {
  const sheet = useSheet();
  const limit = shortestWindowLimit(usage.limits);

  if (!limit) return null;

  return (
    <FieldGroup.Link
      title="Usage"
      leading="usage"
      value={`${limit.usedPercent}%`}
      ring={{
        percent: limit.usedPercent,
        tone: usageNearlyFull(limit) ? 'danger' : undefined,
      }}
      onPress={() => sheet.push(usagePage)}
    />
  );
}

/*
 * What a message can carry: the camera, files and photos, and the screen where the Device can share it. A call, not a
 * component: the FieldGroup finds its sections by element type, and wraps anything else in a card of its own.
 */
function addSection({ layout, close }: SectionProps): ReactElement {
  const { props } = layout;
  const [share] = screenShareChoice(props);

  return (
    <FieldGroup.Section key="add" title="Add">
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
