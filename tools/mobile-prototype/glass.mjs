import { BandCapsule } from '@probe/band';
import { createElement as h, useState, useLayoutEffect, useRef } from 'react';
import { View, Text, Pressable } from 'react-native';
// Matched scene only, selected explicitly. The pill itself is Argo's BandCapsule.
import { Uniwind } from 'uniwind';

function report(record) {
  if (typeof process !== 'undefined' && process.release?.name === 'node')
    console.error('timing ' + JSON.stringify(record));
  else console.log('Band timing', JSON.stringify(record));
}

const box = { x: 40, y: 40, width: 240, height: 80 };

function stripe(color, i) {
  return h(View, {
    key: color,
    style: {
      position: 'absolute',
      left: i * 80,
      top: 0,
      width: 80,
      height: 160,
      backgroundColor: color,
    },
  });
}

function useMotion() {
  const [phase, set] = useState(0);
  const flipped = phase % 2 === 1;
  const dark = phase >= 2;
  const begin = useRef(0);
  const [position, move] = useState(40);
  useLayoutEffect(() => {
    if (phase !== 2) return;
    const times = [];
    let cancelled = false;

    function advance() {
      if (cancelled) return;
      times.push(performance.now());
      move(40 + times.length);

      if (times.length < 32) requestAnimationFrame(advance);
      else report({ times });
    }

    requestAnimationFrame(advance);

    return () => {
      cancelled = true;
    };
  }, [phase]);
  useLayoutEffect(() => {
    Uniwind.setTheme(dark ? 'dark' : 'light');

    if (begin.current) {
      const t = begin.current;
      begin.current = 0;
      const commit = performance.now() - t;
      requestAnimationFrame(() =>
        report({ phase, commit, raf: performance.now() - t }),
      );
    }
  }, [phase, dark]);

  function onPress() {
    if (phase === 1) move(40);
    begin.current = performance.now();
    set((v) => (v + 1) % 4);
  }

  return { phase, dark, flipped, position, onPress };
}

export function ScanCodeView() {
  const { phase, dark, flipped, position, onPress } = useMotion();
  const colors = ['#115dcc', '#fdc538', '#ec485a', '#30ba91'];

  const label = [
    'Reverse colors',
    'Move in dark',
    'Reverse in dark',
    'Reset scene',
  ][phase];

  return h(
    View,
    {
      style: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: dark ? '#111111' : '#ffffff',
      },
    },
    h(
      View,
      { style: { width: 320, height: 160 }, testID: 'scene' },
      ...(flipped ? colors.reverse() : colors).map(stripe),
      h(BandCapsule, {
        side: 'leading',
        box: { ...box, x: dark ? position : 40 },
      }),
    ),
    h(
      Pressable,
      {
        accessibilityLabel: label,
        onPress,
        style: {
          marginTop: 24,
          width: 240,
          height: 48,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#e7edf9',
          borderRadius: 24,
        },
      },
      h(Text, { style: { color: '#183761', fontSize: 16 } }, label),
    ),
  );
}
