import { RunScreen } from './run-screen';
import { terminalColumns, terminalRows } from './terminal';

/*
 * A Terminal runs the person's own login shell, which has no command boundaries: nothing in a
 * pseudo-terminal says where one command's output starts, where it ends or what it exited with.
 * So a command pressed in the Feed is typed with a marker line on either side of it. A terminal
 * draws an OSC sequence as nothing, so neither marker shows on the screen; only the shell's echo
 * of the lines it was typed does, as it does for anything a person types.
 */
const beginMarker = '\u001b]697;argo-begin\u0007';

const endPrefix = '\u001b]697;argo-end;';

const bell = '\u0007';

/*
 * What the shell prints around a command, as the terminal receives it. A test prints these rather
 * than typing them out again, so a marker can never be changed in one place alone.
 */
export const commandMarkers = {
  begin: beginMarker,
  end: (exitCode: number): string => `${endPrefix}${exitCode}${bell}`,
} as const;

// What the shell is told to print. Written with the escapes `printf` expands, so the echo of this line is never read back as the marker itself.
const beginLine = String.raw`printf '\033]697;argo-begin\007'`;

const endLine = String.raw`printf '\033]697;argo-end;%d\007' "$?"`;

// Enter, in a pseudo-terminal.
const enter = '\r';

/*
 * The lines the shell reads after the begin marker, and so echoes back: an interactive shell reads
 * and echoes a line at a time, so each one lands in the output after the marker, behind the prompt
 * that read it. The capture knows them, so it can take them back out.
 */
export const commandEcho = (command: string): string[] => [
  ...command.trimEnd().split('\n'),
  endLine,
];

/*
 * The whole block runs, line by line, as it would had the person typed it. The marker that reports
 * the exit status stands on its own line rather than after a semicolon, so a block ending in a
 * comment still reports.
 */
export function terminalCommandInput(command: string): string {
  return [beginLine, ...commandEcho(command), ''].join(enter);
}

/*
 * How much of the text's end could still turn out to be the start of a marker that arrived split
 * across two reads. Nothing is held back in the ordinary case, so output is drawn as it comes.
 */
function openMarkerLength(text: string, marker: string): number {
  const most = Math.min(text.length, marker.length - 1);

  for (let length = most; length > 0; length -= 1)
    if (text.endsWith(marker.slice(0, length))) return length;

  return 0;
}

const lineLimit = 1000;

const joined = (parts: string[]): string =>
  parts.filter((part) => part !== '').join('\n');

/*
 * The shell's echo of a line it read, drawn behind the prompt that read it: the drawn row ends with
 * the line, or, where the line was long enough to wrap, the rows it wrapped over end with it.
 */
/*
 * What a prompt ends in, so a line of output that happens to end in a typed line is not mistaken
 * for the shell drawing that line back.
 */
const promptEnds = new Set(['%', '$', '#', '>', '\u276f', '\u203a', '\u279c']);

const prompt = (text: string): boolean =>
  text === '' || promptEnds.has(text.trimEnd().slice(-1));

/*
 * How many drawn rows the shell spent printing `line` back, or 0 if it did not. A long line wraps,
 * so the echo can span rows; past the first row only the line itself can have wrapped.
 */
const echoed = (rows: readonly string[], line: string): number => {
  let text = '';

  for (const [taken, row] of rows.entries()) {
    text += row;

    if (taken > 0 && !line.endsWith(text.slice((rows[0] ?? '').length)))
      return 0;

    if (text.endsWith(line) && prompt(text.slice(0, text.length - line.length)))
      return taken + 1;

    if (text.length > line.length) return 0;
  }

  return 0;
};

/*
 * What the command printed, with the shell's echo of what it was told to run taken out. Each line
 * is echoed before it runs, so the echoes come back in the order they were typed and each is taken
 * only once: an output line that happens to read like a later line of the block is kept.
 */
function withoutEcho(
  rows: readonly string[],
  echo: readonly string[],
): string[] {
  const printed: string[] = [];
  let next = 0;

  for (let row = 0; row < rows.length; row += 1) {
    const line = echo[next];
    const taken = line === undefined ? 0 : echoed(rows.slice(row), line);

    if (taken === 0) printed.push(rows[row] ?? '');
    else next += 1;

    row += Math.max(taken, 1) - 1;
  }

  return printed;
}

/*
 * What one command printed, read out of everything its Terminal said while it ran. The output is
 * drawn by a terminal rather than stripped of its escapes, so a progress line that rewrote itself
 * reads as the line it ended on and a coloured line reads as its words.
 */
export class TerminalCommandCapture {
  private readonly screen = new RunScreen(terminalColumns, terminalRows);
  private readonly echo: string[];
  private held = '';
  private started = false;
  private ended = false;
  private code: number | null = null;

  // `echo` is what the shell was told to run, which it prints back as it reads each line.
  public constructor(echo: readonly string[] = []) {
    this.echo = [...echo];
  }

  public get done(): boolean {
    return this.ended;
  }

  public get exitCode(): number | null {
    return this.code;
  }

  public write(data: string): void {
    if (this.ended) return;

    this.held += data;
    this.drain();
  }

  // Everything the command printed, as the terminal drew it, without the shell's echo of it.
  public async text(): Promise<string> {
    const { screen, scrollback } = await this.screen.read(lineLimit);
    const drawn = joined([scrollback, screen]);

    return withoutEcho(drawn.split('\n'), this.echo).join('\n').trimEnd();
  }

  public dispose(): Promise<void> {
    return this.screen.dispose();
  }

  private drain(): void {
    if (!this.started && !this.takeBegin()) return;

    this.takeOutput();
  }

  // Nothing before the begin marker is the command's: it is the echo of the lines it was typed.
  private takeBegin(): boolean {
    const at = this.held.indexOf(beginMarker);

    if (at === -1) {
      const open = openMarkerLength(this.held, beginMarker);
      this.held = open === 0 ? '' : this.held.slice(-open);

      return false;
    }

    this.held = this.held.slice(at + beginMarker.length);
    this.started = true;

    return true;
  }

  private takeOutput(): void {
    const at = this.held.indexOf(endPrefix);

    if (at === -1) {
      const open = openMarkerLength(this.held, endPrefix);
      this.take(this.held.length - open);

      return;
    }

    this.take(at);
    this.takeEnd();
  }

  // The exit status is only known once the marker closes; until then its digits may still be arriving.
  private takeEnd(): void {
    const closes = this.held.indexOf(bell, endPrefix.length);

    if (closes === -1) return;

    this.code = Number.parseInt(this.held.slice(endPrefix.length, closes), 10);
    this.held = '';
    this.ended = true;
  }

  // Draws the command's output up to this point and keeps the rest, which may still be a marker.
  private take(length: number): void {
    if (length <= 0) return;

    this.screen.write(this.held.slice(0, length));
    this.held = this.held.slice(length);
  }
}
