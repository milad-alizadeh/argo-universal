import AsyncStorage from '@react-native-async-storage/async-storage';

const key = 'inspector-width';

type HeldWidthStorage = {
  read: PromiseWithResolvers<string | null>;
  firstWrite: PromiseWithResolvers<void>;
  reads: number;
  writes: string[];
};

export function holdInspectorWidthStorage(): HeldWidthStorage & {
  close: () => void;
} {
  const storage: HeldWidthStorage = {
    read: Promise.withResolvers(),
    firstWrite: Promise.withResolvers(),
    reads: 0,
    writes: [],
  };

  const { getItem, setItem } = AsyncStorage;

  AsyncStorage.getItem = (name, callback): Promise<string | null> => {
    if (name !== key) return getItem(name, callback);

    storage.reads += 1;

    return storage.read.promise;
  };

  AsyncStorage.setItem = (name, value, callback): Promise<void> => {
    if (name !== key) return setItem(name, value, callback);

    storage.writes.push(value);

    return storage.writes.length === 1
      ? storage.firstWrite.promise
      : Promise.resolve();
  };

  return {
    ...storage,
    get reads() {
      return storage.reads;
    },
    close: () => {
      storage.read.resolve(null);
      storage.firstWrite.resolve();
      AsyncStorage.getItem = getItem;
      AsyncStorage.setItem = setItem;
    },
  };
}
