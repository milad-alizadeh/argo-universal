import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { glideMilliseconds } from './feed-glide';

export interface WrittenRow {
  // Whether the row is being written, so its growth glides.
  writing: boolean;
  // For the row's Markdown (`MarkdownWriting`), told as its text starts and stops being written.
  onWriting: (writing: boolean) => void;
}

interface Release {
  // Lets the row go one glide from now, unless it is written again first.
  later: () => void;
  // Keeps the row written.
  cancel: () => void;
}

function useRelease(
  key: string,
  setHeld: Dispatch<SetStateAction<string | null>>,
): Release {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancel = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const later = useCallback(() => {
    cancel();
    timer.current = setTimeout(
      () => setHeld((held) => (held === key ? null : held)),
      glideMilliseconds,
    );
  }, [cancel, key, setHeld]);

  useEffect(() => cancel, [cancel]);

  return { later, cancel };
}

/*
 * A row is written from its first streamed text until its Markdown has revealed the last of it, which is after the
 * answer finished: the reveal releases streamed text on its own ticks. It stays written for one glide past that, so
 * the list's follow of the last line, which lands after the line is drawn, glides as the lines before it did. A row
 * recycled for another entry starts over.
 */
export function useWrittenRow(key: string, streaming: boolean): WrittenRow {
  const [held, setHeld] = useState<string | null>(null);

  if (streaming && held !== key) setHeld(key);

  const markdowns = useRef(0);
  const { later, cancel } = useRelease(key, setHeld);

  const onWriting = useCallback(
    (writing: boolean) => {
      markdowns.current += writing ? 1 : -1;

      if (writing) cancel();
      else if (markdowns.current === 0) later();
    },
    [cancel, later],
  );

  const writtenHere = held === key;

  // A row that stops streaming with no Markdown being written has nothing left to reveal.
  useEffect(() => {
    if (writtenHere && !streaming && markdowns.current === 0) later();
  }, [later, streaming, writtenHere]);

  return { writing: streaming || writtenHere, onWriting };
}
