import type { AppCandidate } from '@repo/contracts';
import { Button } from '@repo/kit/primitives/actions/button';
import { Text } from '@repo/kit/primitives/content/text';
import { useState, type ReactElement } from 'react';
import { Pressable, View } from 'react-native';

// Below the Inspector's own heading.
const headingLevel = 3;

function RadioMark({ on }: { on: boolean }): ReactElement {
  return (
    <View
      className={`size-4 items-center justify-center rounded-full border ${on ? 'border-foreground' : 'border-border'}`}
    >
      {on && <View className="size-2 rounded-full bg-foreground" />}
    </View>
  );
}

function Candidate({
  candidate,
  on,
  onPress,
}: {
  candidate: AppCandidate;
  on: boolean;
  onPress: () => void;
}): ReactElement {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: on }}
      accessibilityLabel={candidate.label}
      onPress={onPress}
      className={`flex-row items-center gap-3 rounded-lg px-3 py-2 ${on ? 'bg-muted' : ''}`}
    >
      <RadioMark on={on} />
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1}>{candidate.label}</Text>
        <Text role="secondary" tone="muted" numberOfLines={1}>
          {candidate.detail}
        </Text>
      </View>
    </Pressable>
  );
}

// Discovery found more than one way to run the app. Argo asks, with where each came from, instead of guessing.
export function AppChooser({
  candidates,
  compact,
  onChoose,
}: {
  candidates: readonly AppCandidate[];
  compact?: boolean;
  onChoose: (candidateId: string) => void;
}): ReactElement {
  const [first] = candidates;
  const [chosen, setChosen] = useState(first?.id);

  return (
    <View className="min-h-0 flex-1 gap-3 p-4">
      <View className="gap-1">
        <Text role="heading" aria-level={headingLevel}>
          Which app should open here?
        </Text>
        <Text role="secondary" tone="muted">
          Found more than one way to run this project.
        </Text>
      </View>
      <View accessibilityRole="radiogroup" className="gap-1">
        {candidates.map((candidate) => (
          <Candidate
            key={candidate.id}
            candidate={candidate}
            on={candidate.id === chosen}
            onPress={() => setChosen(candidate.id)}
          />
        ))}
      </View>
      <View className="flex-1" />
      <View className={compact ? '' : 'flex-row justify-end'}>
        <Button
          label="Run"
          fullWidth={compact}
          disabled={chosen === undefined}
          onPress={() => chosen !== undefined && onChoose(chosen)}
        />
      </View>
    </View>
  );
}
