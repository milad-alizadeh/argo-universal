import type { ProjectInfo } from '@repo/contracts';
import type { ProjectDetailsItem } from '@repo/contracts/plugins/wire';
import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { Screen } from '@repo/kit/primitives/scaffolds/screen';
import type * as React from 'react';
import type { ReadItem } from '#features/plugins';
import { homePath, SettingsLoading } from '#features/settings';
import {
  accountsSection,
  type ProjectAccountsProps,
} from './project-detail-accounts';
import {
  newSessionsSections,
  type ProjectNewSessionsControls,
} from './project-detail-new-sessions';
import { pluginSections, type OpenPluginPage } from './project-detail-plugins';
import { removeSection } from './project-detail-remove';
import {
  useRunSettingsSections,
  type ProjectRunSettingsControls,
} from './project-detail-run-settings';

export type ProjectLoad =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'loaded'; project: ProjectInfo };

export interface ProjectDetailViewProps {
  // The name the page was opened with; the title until the Project loads.
  name: string;
  project: ProjectLoad;
  // The Device the Project is on, given only when that is another Device; pairing does not exist yet, so the screen passes none.
  otherDevice?: string;
  onBack?: () => void;
  // What Plugins add to this Project (the `argo/project/details/v1` Slot), one titled section each, after Argo's own Folder, Accounts and New Sessions (ADR-0046).
  pluginItems?: readonly ReadItem<ProjectDetailsItem>[];
  // Opens the Plugin page a row drills into (ADR-0046); a row with no action never calls it.
  onOpenPluginPage?: OpenPluginPage;
  // The Accounts this Project chose per host, drawn below Folder; omitted until the Server has answered.
  accounts?: ProjectAccountsProps;
  // What changes where this Project's Sessions start and what archiving them does; omitted until the page can save one.
  newSessions?: ProjectNewSessionsControls;
  runSettings?: ProjectRunSettingsControls;
  // Asks before removing the Project from Argo; omitted until the page can remove one.
  onRemove?: () => void;
}

type BodyProps = Pick<
  ProjectDetailViewProps,
  | 'project'
  | 'name'
  | 'otherDevice'
  | 'pluginItems'
  | 'onOpenPluginPage'
  | 'accounts'
  | 'newSessions'
  | 'runSettings'
  | 'onRemove'
>;

type SectionsProps = Pick<
  ProjectDetailViewProps,
  | 'otherDevice'
  | 'pluginItems'
  | 'onOpenPluginPage'
  | 'accounts'
  | 'newSessions'
  | 'runSettings'
  | 'onRemove'
> & {
  project: ProjectInfo;
};

// One Project: its folder, its Accounts, where its new Sessions start, what Plugins add, and Remove.
export function ProjectDetailView(
  props: ProjectDetailViewProps,
): React.JSX.Element {
  return (
    <Screen title={props.name} onBack={props.onBack}>
      <ProjectBody {...props} />
    </Screen>
  );
}

function ProjectBody({
  project,
  name,
  ...sections
}: BodyProps): React.JSX.Element {
  if (project.status !== 'loaded')
    return <UnloadedProject status={project.status} name={name} />;

  return (
    <ProjectSections
      key={project.project.id}
      project={project.project}
      {...sections}
    />
  );
}

type UnloadedProps = { status: 'loading' | 'missing'; name: string };

const UnloadedProject = ({ status, name }: UnloadedProps): React.JSX.Element =>
  status === 'loading' ? (
    <SettingsLoading label="Loading the Project…" />
  ) : (
    <FieldGroup>
      <FieldGroup.Section>
        <FieldGroup.Value
          title={`The Server has no Project named ${name}.`}
          value=""
        />
      </FieldGroup.Section>
    </FieldGroup>
  );

// FieldGroup finds its sections by element type, so each is an element built here, not a component.
function ProjectSections(props: SectionsProps): React.JSX.Element {
  const { project, otherDevice, pluginItems = [], accounts } = props;

  const runSettings = useRunSettingsSections(
    project.folderExists ? props.runSettings : undefined,
  );

  return (
    <FieldGroup>
      {folderSection(project, otherDevice)}
      {accountsSection(accounts)}
      {newSessionsSections(project, props.newSessions)}
      {runSettings}
      {pluginSections(pluginItems, props.onOpenPluginPage)}
      {removeSection(props.onRemove)}
    </FieldGroup>
  );
}

function folderSection(
  project: ProjectInfo,
  otherDevice: string | undefined,
): React.JSX.Element {
  return (
    <FieldGroup.Section title="Folder">
      {otherDevice ? (
        <FieldGroup.Value title="Device" value={otherDevice} />
      ) : null}
      <FieldGroup.Value title="Path" value={homePath(project.path)} />
    </FieldGroup.Section>
  );
}
