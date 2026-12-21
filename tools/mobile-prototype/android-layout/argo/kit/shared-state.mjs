/*
 * Expo UI's ObservableState, a value JavaScript and a Compose view share. On a device both hold
 * one native object. Here the object is the Compose peer's and this class mirrors it: a write
 * goes down with the next tree, and what the view wrote comes back ahead of its events.
 */
const live = new Map();

let issued = 0;

let write = () => {};

export const onStateWrite = (show) => {
  write = show;
};

export class ObservableState {
  __expo_ui_shared_object__ = true;

  __expo_shared_object_id__ = ++issued;

  #value;

  #writes = 1;

  constructor({ value }) {
    this.#value = value;
    live.set(this.__expo_shared_object_id__, this);
  }

  getValue() {
    return this.#value;
  }

  setValue({ value }) {
    this.#value = value;
    this.#writes += 1;
    write();
  }

  setOnChange(callback) {
    if (callback) throw new Error('No UI runtime runs worklets');
  }

  release() {
    live.delete(this.__expo_shared_object_id__);
  }

  received(value) {
    this.#value = value;
  }

  sent() {
    return [this.__expo_shared_object_id__, this.#writes, this.#value];
  }
}

// Every live state as [id, number of writes, value], for the peer to create or update.
export const sharedStates = () => [...live.values()].map((s) => s.sent());

export function receiveState({ id, value }) {
  console.error('source shared state', id);
  live.get(id)?.received(value);
}
