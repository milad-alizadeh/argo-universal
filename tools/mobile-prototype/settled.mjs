// Half a 60 Hz frame: long enough for a store that tells React from a timer, as TanStack Query's does.
const grace = 8;

// Frames drawn so far, and how many there were when the last touch or key began.
let drawn = 0;

let before = 0;

export const countFrame = () => {
  drawn += 1;
};

export const touched = () => {
  before = drawn;
};

/*
 * A touch that changed an Android view and nothing in React still changed the window. React's own
 * frame serves for both, so this one is drawn only when React has none.
 */
export function settled(frame) {
  const start = before;

  setTimeout(() => {
    if (drawn === start) frame();
  }, grace);
}
