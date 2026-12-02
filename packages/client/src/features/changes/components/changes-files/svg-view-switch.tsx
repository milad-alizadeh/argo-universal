import { Pressable } from '@repo/kit/primitives/actions/pressable';
import { Icon } from '@repo/kit/primitives/content/icon';
import type { IconName } from '@repo/kit/symbols/icon-names';
import type * as React from 'react';
import { View } from 'react-native';

interface SwitchOption {
  lines: boolean;
  icon: IconName;
  label: string;
}

const options: readonly SwitchOption[] = [
  { lines: true, icon: 'code', label: 'Show lines' },
  { lines: false, icon: 'file-image', label: 'Show image' },
];

interface SvgViewSwitchProps {
  // The SVG shows its lines rather than its drawing.
  lines: boolean;
  onLinesChange: (lines: boolean) => void;
}

// An SVG's choice between its drawing and its line diff, as a pair of icon buttons in its header; the one in force is raised.
export function SvgViewSwitch(props: SvgViewSwitchProps): React.JSX.Element {
  return (
    <View role="radiogroup" aria-label="SVG view" className="flex-row gap-0.5">
      {options.map((option) => {
        const selected = option.lines === props.lines;

        return (
          <Pressable
            key={option.icon}
            role="radio"
            aria-checked={selected}
            aria-label={option.label}
            onPress={() => props.onLinesChange(option.lines)}
            className={`h-6 w-7 items-center justify-center rounded-md ${
              selected ? 'border border-border bg-card' : ''
            }`}
          >
            <Icon name={option.icon} size="sm" tone={selected ? undefined : 'muted'} />
          </Pressable>
        );
      })}
    </View>
  );
}
