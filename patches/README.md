# Dependency patches

## Legend List 3.9.2

Keep the iOS opening-scroll hunk for [Legend List issue #547](https://github.com/LegendApp/legend-list/issues/547). A row appended during `initialScrollAtEnd` has no measured position yet. The hunk retains the observed scroll offset until layout can resolve the new target.

On the stock `v3.9.2` source, running `bun test __tests__/core/bootstrapInitialScroll.rearm.test.ts` with the test from [upstream PR #549](https://github.com/LegendApp/legend-list/pull/549) produced 0 passes and 3 failures. The assertion for the missing row position expected a bootstrap scroll offset of 200 and received 0. The other assertions cover additional upstream changes beyond this hunk.

The iOS Storybook fixture `Feed/Feed/Opening Append` appends an Agent message on the first animation frame after mount. On the iOS 27.2 simulator, the appended row had no position at retarget time in both runs. The list had observed an offset of 16,265.75 points and the stock calculation returned 0. Both builds recovered to show the appended message at the end of the Feed. The upstream test is the reason to retain the hunk.
