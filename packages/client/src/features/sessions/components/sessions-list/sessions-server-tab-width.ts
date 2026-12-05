// The sidebar is the strongest inset, so fitting it also leaves room on a phone.
export const sidebarTabInset = 10;

// Make room for both tabs at rest while keeping their intrinsic widths when they fit.
export function serverTabMaxWidth(
  viewportWidth: number,
  serverCount: number,
): number | undefined {
  return serverCount === 2 && viewportWidth > sidebarTabInset
    ? (viewportWidth - sidebarTabInset) / serverCount
    : undefined;
}
