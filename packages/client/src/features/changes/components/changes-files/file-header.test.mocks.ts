import { screen, waitFor } from 'storybook/test';

// Long enough for a busy runner to scroll past a few long diffs.
const revealTimeoutMs = 10_000;

/*
 * The Changes list draws a file's header only near the reader, as it does every row. Scrolls down half a screen at a
 * time until the file's header is drawn, as a reader would to reach it.
 */
export const revealFileHeader = (path: string): Promise<HTMLElement> =>
  waitFor(
    () => {
      const header = screen.queryByRole('button', { name: `Diff for ${path}` });

      if (header) return header;

      const list = screen.getByRole('list', { name: 'Changed files' });
      list.scrollTop += list.clientHeight / 2;

      throw new Error(`Scrolling to ${path}`);
    },
    { timeout: revealTimeoutMs },
  );
