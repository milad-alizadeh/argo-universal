import {
  useEffect,
  useState,
  type ComponentRef,
  type ReactElement,
  type RefObject,
} from 'react';
import { Keyboard, TextInput } from 'react-native';

// How tall the system keyboard stands, so what floats at the bottom rises above it.
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', (event) =>
      setHeight(event.endCoordinates.height),
    );

    const hidden = Keyboard.addListener('keyboardDidHide', () => setHeight(0));

    return (): void => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return height;
}

/*
 * The field the system keyboard types into. It holds nothing: each change is sent to the device and the field starts empty
 * again, so the device's own field is the only one with text. Delete is a key press, since an empty field has no text to change.
 */
export function KeyboardInput({
  input,
  onType,
}: {
  input: RefObject<ComponentRef<typeof TextInput> | null>;
  onType: (text: string) => void;
}): ReactElement {
  return (
    <TextInput
      ref={input}
      value=""
      accessibilityLabel="Keyboard"
      autoCapitalize="none"
      autoCorrect={false}
      spellCheck={false}
      blurOnSubmit={false}
      submitBehavior="submit"
      onChangeText={onType}
      onKeyPress={({ nativeEvent }) => {
        if (nativeEvent.key === 'Backspace') onType('\b');
      }}
      onSubmitEditing={() => onType('\n')}
      style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }}
    />
  );
}
