import { hostModule } from './host-module.mjs';

/*
 * The app's list as published. It asks for React Native's C++ when it loads, to choose between
 * measuring rows as a phone does and waiting for their layout events.
 */
const lists = new Map();

export function legendList(folder, { React, native }) {
  const file = folder + '/react-native.js';

  if (lists.has(file)) return lists.get(file);

  global.nativeFabricUIManager = {};

  try {
    const module = hostModule(file, {
      react: React,
      'react-native': native,
      'use-sync-external-store/shim': React,
    });

    lists.set(file, module);

    return module;
  } finally {
    delete global.nativeFabricUIManager;
  }
}
