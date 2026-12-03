// A path that becomes usable can release a pending retry. An initial snapshot
// or duplicate update says nothing changed.
export function retryOnConversationPathChange(
  retry: () => void,
): (path: string) => void {
  let previous: string | undefined;

  return (path) => {
    const changed = previous !== undefined && previous !== path;
    previous = path;
    if (changed && (path === 'satisfied' || path.startsWith('satisfied,')))
      retry();
  };
}
