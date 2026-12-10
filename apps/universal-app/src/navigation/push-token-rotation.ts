/*
 * Reading the device token makes the phone's notification system announce it, so a listener that rereads on every
 * announcement hears its own reading and reads again, without end. This holds the token last announced, so only a
 * token that differs from it counts as the rotation the listener exists for.
 */
export interface TokenRotation {
  // Takes in the token just announced and answers whether it differs from the one held.
  notice: (token: string) => boolean;
}

export function tokenRotation(): TokenRotation {
  let held: string | undefined;

  return {
    notice(token) {
      const rotated = held !== undefined && held !== token;

      held = token;

      return rotated;
    },
  };
}
