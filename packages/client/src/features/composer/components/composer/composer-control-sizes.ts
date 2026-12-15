export const composerFieldControlSize = {
  diameter: 32,
  hitSize: 44,
} as const;

export const conversationControlGap = 6;

export const conversationControlFadeDuration = 150;

/*
 * The phone's Composer bar: the field and the round buttons beside it share this height, on one baseline. One
 * constant, because taking the height from the field's own layout and handing it to SwiftUI's glass row put the
 * circles a fraction of a point off the field's baseline.
 *
 * It is meant to equal the height UIKit draws the Sessions list's docked search bar at
 * (`screen-search-bar.ios.tsx`), so nothing moves between the list and a Session. UIKit owns that bar and nothing
 * can read the number from it, so the match has to be measured on a device by hand. That has NOT been done: this
 * is the height the Composer has always drawn, and the search bar is known to be a little taller. The bottom
 * offset already matches, through `useGlassBarSpace`.
 */
export const phoneComposerBarHeight = 44;

// The resting field is a capsule, so its radius is half the bar.
export const phoneComposerBarRadius = phoneComposerBarHeight / 2;

// The tray's side inset on a phone: the field's radius, where the tray's sides meet the field's straight edges.
export const phoneTrayInset = phoneComposerBarRadius;

// What stands between the tray and the field while a call is open here, where the tray no longer tucks under it.
export const phoneTrayCallGap = 6;
