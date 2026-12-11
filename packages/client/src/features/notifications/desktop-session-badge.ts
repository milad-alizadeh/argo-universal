export function publishDesktopSessionBadge(count: number): void {
  globalThis.window?.argo?.setSessionBadge?.(count);
}
