import { FieldGroup } from '@repo/kit/primitives/fields/field-group';
import type * as React from 'react';
import type { ComposerConfigurationProps } from './configuration-types';
import {
  currentEffort,
  isSwitchEnabled,
  optionIcon,
  switches,
  switchOptionValue,
  type SwitchConfiguration,
} from './configuration-values';

interface TuningProps {
  configuration: ComposerConfigurationProps;
}

interface SwitchProps extends TuningProps {
  option: SwitchConfiguration;
}

// A call, so the section places each switch row.
export function switchOptions(props: TuningProps): React.JSX.Element[] {
  return switches(props.configuration).map((option) =>
    configurationSwitch({ ...props, option }),
  );
}

function configurationSwitch(props: SwitchProps): React.JSX.Element {
  const { configuration, option } = props;

  return (
    <FieldGroup.Toggle
      key={option.configId}
      title={option.name}
      leading={optionIcon(option)}
      value={isSwitchEnabled(option)}
      onValueChange={(checked) =>
        configuration.onConfigChange(
          option.configId,
          switchOptionValue(option, checked),
        )
      }
    />
  );
}

// The Field measures the available width before choosing segments or a menu.
export function effortSegments({
  configuration,
}: TuningProps): React.JSX.Element | null {
  const { option, selected, choices } = currentEffort(configuration);

  if (!option || !selected) return null;

  return (
    <FieldGroup.Segmented
      key="effort"
      title="Effort"
      leading="effort"
      options={choices.map(({ name, value }) => ({ label: name, value }))}
      value={selected.value}
      onValueChange={(value) =>
        configuration.onConfigChange(option.configId, value)
      }
    />
  );
}
