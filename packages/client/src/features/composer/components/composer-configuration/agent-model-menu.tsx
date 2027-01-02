import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import { PopoverHoverGroup } from '@repo/kit/primitives/overlays/popover';
import { useState, type ReactElement, type ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';
import type { ComposerContext } from '../../utils/status';
import { ContextField } from '../composer-status/context-field';
import { agentRow } from './agent-row';
import { configurationPicker } from './configuration-picker';
import {
  loadingSections,
  useConfigurationRows,
} from './configuration-skeleton';
import { effortSegments, switchOptions } from './configuration-tuning';
import type { ComposerConfigurationProps } from './configuration-types';
import {
  currentEffort,
  loadingConfiguration,
  modelName,
  optionIcon,
  otherSelections,
  selection,
  switches,
} from './configuration-values';
import { useAgentPick, type AgentPick } from './use-agent-pick';

interface MenuProps {
  configuration: ComposerConfigurationProps;
}

interface ContentsProps extends MenuProps {
  // The desktop popover's menu, rather than a sheet's page.
  wide: boolean;
  context?: ComposerContext;
  close?: () => void;
}

interface SectionsProps extends ContentsProps {
  // A header over the rows, which then keep Effort and the switches in the one section, as in the plus sheet.
  title?: string;
  // Rows of the caller's own after Configure's, in the same section, such as the plus sheet's Permission.
  trailing?: ReactNode;
}

interface SectionProps extends SectionsProps {
  picking: AgentPick;
  rows: ReturnType<typeof useConfigurationRows>;
}

const nothing = (): void => {};

/*
 * Configure's settings as a FieldGroup, with no section titles (ADR-0042): the Agent, Model and the Agent's
 * other choices open their pages beside it on a desktop and push them on the Sheet's own stack elsewhere; Effort
 * is a segmented control and the Agent's on/off options are toggles.
 */
export function AgentModelMenu(props: ContentsProps): ReactElement {
  const layout = useMenuLayout(props);
  const sections = useMenuSections(props);
  const { context, close } = props;

  return (
    <View
      className={
        props.wide ? undefined : 'native:flex-1 bg-content web:wide:bg-card'
      }
      {...layout}
    >
      <PopoverHoverGroup>
        <FieldGroup>
          {context && close && (
            <FieldGroup.Section>
              <ContextField context={context} close={close} />
            </FieldGroup.Section>
          )}
          {sections}
        </FieldGroup>
        <ConfigurationStatus configuration={props.configuration} />
      </PopoverHoverGroup>
    </View>
  );
}

/*
 * Configure's rows as sections for another FieldGroup, under one header: the Agent, Model, the Agent's other choices,
 * Effort and its switches. The phone's plus sheet shows them among its own rows.
 */
export function useAgentModelSections(
  configuration: ComposerConfigurationProps,
  title: string,
  trailing?: ReactNode,
): ReactNode[] {
  return useMenuSections({ configuration, wide: false, title, trailing });
}

function useMenuSections(props: SectionsProps): ReactNode[] {
  const { configuration } = props;
  const change = configuration.agentChoices?.onChange ?? nothing;
  const picking = useAgentPick(configuration, change);

  const rows = useConfigurationRows(
    configuration,
    loadingConfiguration(configuration),
  );

  return menuSections({ ...props, picking, rows });
}

/*
 * The settled sections, or the Agent and placeholder rows while the Agent's settings are on their way. A FieldGroup
 * reads its sections from what it is given, so these are calls rather than components.
 */
function menuSections(props: SectionProps): ReactNode[] {
  const oneSection = props.wide || props.title !== undefined;

  if (loadingConfiguration(props.configuration))
    return loadingSections({
      rows: props.rows,
      agent: agentRow(props.configuration, props.picking),
      wide: oneSection,
      title: props.title,
      trailing: props.trailing,
    });

  const tuning = tuningRows(props.configuration);

  return [
    choicesSection(props, oneSection ? tuning : null),
    !oneSection && tuning && (
      <FieldGroup.Section key="tuning">{tuning}</FieldGroup.Section>
    ),
  ];
}

function ConfigurationStatus({ configuration }: MenuProps): ReactNode {
  return configuration.status ?? null;
}

function hasTuning(configuration: ComposerConfigurationProps): boolean {
  return (
    switches(configuration).length > 0 ||
    !!currentEffort(configuration).selected
  );
}

function choicesSection(props: SectionProps, tuning: ReactNode): ReactElement {
  const { configuration } = props;

  return (
    <FieldGroup.Section key="choices" title={props.title}>
      {agentRow(configuration, props.picking)}
      {modelRow(configuration)}
      {otherSelections(configuration).map((option) =>
        configurationPicker({
          configuration,
          option,
          title: option.name,
          leading: optionIcon(option),
        }),
      )}
      {tuning}
      {props.trailing}
    </FieldGroup.Section>
  );
}

function modelRow(
  configuration: ComposerConfigurationProps,
): ReactElement | null {
  const model = selection(configuration, 'model');

  if (!model) return null;

  return configurationPicker({
    configuration,
    option: model,
    title: 'Model',
    leading: 'thinking',
    choiceLabel: modelName,
  });
}

// Effort first and the Agent's switches after it, Fast mode last, on every platform (owner, 2026-10-24).
function tuningRows(
  configuration: ComposerConfigurationProps,
): ReactElement | null {
  if (!hasTuning(configuration)) return null;

  return (
    <>
      {effortSegments({ configuration })}
      {switchOptions({ configuration })}
    </>
  );
}

/*
 * The card keeps the height it had before the switch, so its rows fill in where they stand instead of the popover
 * shrinking to a line and growing back (owner, 2026-10-20).
 */
function useMenuLayout(
  props: ContentsProps,
): Pick<ViewProps, 'style' | 'onLayout'> {
  const [readyHeight, setReadyHeight] = useState<number>();
  const loading = loadingConfiguration(props.configuration);
  const retainHeight = props.wide && loading;

  return {
    style: retainHeight ? { minHeight: readyHeight } : undefined,
    onLayout: (event) => {
      if (!props.wide || loading) return;
      setReadyHeight(event.nativeEvent.layout.height);
    },
  };
}
