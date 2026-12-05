/*
 * How long a run of arrived text takes to fade in on the web, as ChatGPT's streamed words do. Keep in step with the
 * duration ArrivingRun and ArrivingMarker draw (arriving-run.web.tsx, arriving-marker.web.tsx).
 */
export const fadeMilliseconds = 700;

// How often streamed text is released on the web, as ChatGPT's pacer ticks.
export const paceTickMilliseconds = 50;
