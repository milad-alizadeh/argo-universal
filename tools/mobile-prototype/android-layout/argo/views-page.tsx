import { useState, type ReactElement } from 'react';
import { Text, View } from 'react-native';
import { FittedRow } from '#kit/fitted-row/fitted-row';
import { Pill } from '#primitives/status/pill';

const labels = ['Bug', 'Needs triage', 'Android', 'Good first issue', 'Design'];

const column = { padding: 24, gap: 24 };

// Argo's own kit on one page, for what no Settings page has: layout events, test ids and presses.
export function ViewsPage(): ReactElement {
  const [presses, setPresses] = useState(0);
  const [links, setLinks] = useState(0);

  return (
    <View className="flex-1" style={column} testID="views-page">
      <View style={{ width: 240 }}>
        <FittedRow gap={6} testID="labels">
          {labels.map((label) => (
            <Pill key={label} text={label} />
          ))}
        </FittedRow>
      </View>
      <View className="flex-row">
        <Pill
          text={`Pressed ${presses}`}
          variant="control"
          accessibilityLabel="Add"
          onPress={() => setPresses(presses + 1)}
        />
      </View>
      <Text testID="note">
        {`Opened ${links}. `}
        <Text onPress={() => setLinks(links + 1)}>Read more</Text>
      </Text>
    </View>
  );
}
