// A duration with its unit set apart, as Tool call details and Shell blocks write it: "2.1 s".
export const spacedDuration = (duration: string): string =>
  duration.replace(/(\d)s$/, '$1 s');
