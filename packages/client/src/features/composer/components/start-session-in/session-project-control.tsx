import type { ProjectInfo } from '@repo/contracts';
import { FieldPicker } from '@repo/kit/primitives/fields/field-picker';
import type * as React from 'react';
import { SessionPillMenu, type SessionPillOption } from './session-pill-menu';
import { StartSessionRow } from './start-session-row';
import type { StartSessionLayout } from './start-session-types';

// Wide, it sits in the row after the Server; on phones it is a stacked row, its glyph in the choices' column.
export function SessionProjectControl(
  layout: StartSessionLayout,
): React.JSX.Element {
  if (layout.wide) return <ProjectPicker {...layout} />;

  return (
    <StartSessionRow>
      <ProjectMenu {...layout} />
    </StartSessionRow>
  );
}

// A desktop window: a searchable picker drawn as a bare pill (ADR-0042), a popover with a search field.
function ProjectPicker({ props }: StartSessionLayout): React.JSX.Element {
  return (
    <FieldPicker
      trigger="pill"
      presentation="page"
      searchable
      title="Project"
      leading="folder"
      bare
      disabled={props.disabled}
      value={props.projectId}
      options={projectOptions(props.projects)}
      onValueChange={(id) => changeProject(id, props)}
    />
  );
}

// A phone: the pill's own dropdown menu (ADR-0042, proposed amendment 2026-12-08). Its rows carry no path.
function ProjectMenu({ props }: StartSessionLayout): React.JSX.Element {
  return (
    <SessionPillMenu
      title="Project"
      leading="folder"
      disabled={props.disabled}
      value={props.projectId}
      options={projectMenuOptions(props.projects)}
      onValueChange={(id) => changeProject(id, props)}
    />
  );
}

function changeProject(id: string, props: StartSessionLayout['props']): void {
  if (id !== props.projectId) props.onProjectChange(id);
}

function projectOptions(projects: ProjectInfo[]): ProjectOption[] {
  return projects.map((project) => ({
    value: project.id,
    label: project.name,
    subtitle: project.path,
    icon: 'folder',
  }));
}

type ProjectOption = {
  value: string;
  label: string;
  subtitle: string;
  icon: 'folder';
};

// A Menu row is one line (ADR-0042), so the menu drops the path the picker's page shows under each name.
function projectMenuOptions(projects: ProjectInfo[]): SessionPillOption[] {
  return projectOptions(projects).map(
    ({ subtitle: _path, ...option }) => option,
  );
}
