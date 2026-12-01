export const secondsPerMinute = 60;

export const secondsPerHour = 3600;

const twoDigits = (value: number): string => String(value).padStart(2, '0');

// `0:42`, `31:07`, `1:02:05`, as a video player writes a length.
export function videoDuration(totalSeconds: number): string {
  const whole = Math.round(totalSeconds);
  const hours = Math.floor(whole / secondsPerHour);
  const minutes = Math.floor((whole % secondsPerHour) / secondsPerMinute);
  const seconds = twoDigits(whole % secondsPerMinute);

  return hours > 0
    ? `${hours}:${twoDigits(minutes)}:${seconds}`
    : `${minutes}:${seconds}`;
}
