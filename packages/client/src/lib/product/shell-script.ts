// A shell wrapper's title can be the exact script inside its outer quotes.
export function shellScript(command: string): string | undefined {
  return /^(?:\S*\/)?(?:ba|z)?sh\s+-l?c\s+(['"])([\s\S]*)\1$/.exec(
    command,
  )?.[2];
}
