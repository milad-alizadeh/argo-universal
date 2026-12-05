export function sessionIconBadgeCount(
  platform: 'ios' | 'android',
  serverCount: number,
  attention: number,
): number {
  /*
   * In multi-Server mode the rail still sums all Servers.
   * The iPhone icon cannot receive an independent absolute count from each Server.
   */
  return platform === 'ios' && serverCount !== 1 ? 0 : attention;
}
