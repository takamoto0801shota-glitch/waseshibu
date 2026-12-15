export const MIN_TODAY_TOTAL_MINUTES = 35;
export const MAX_TODAY_TOTAL_MINUTES = 480;

export function clampTodayTotalMinutes(value: number): number {
  const rounded = Math.round(value);
  if (rounded <= 0) return 0;
  return Math.min(
    MAX_TODAY_TOTAL_MINUTES,
    Math.max(MIN_TODAY_TOTAL_MINUTES, rounded)
  );
}

export function splitTodayTotalMinutes(totalMinutes: number): {
  hours: number;
  minutes: number;
} {
  const total = Math.max(0, Math.round(totalMinutes));
  return {
    hours: Math.floor(total / 60),
    minutes: total % 60,
  };
}

export const MAX_BREAK_MINUTES = 600;

/** 休憩・自由時間の最短（4分30秒）。整数分 UI では実質 5 分以上 */
export const MIN_BREAK_MINUTES = 4.5;

export function isBelowMinBreakMinutes(minutes: number): boolean {
  return Number.isFinite(minutes) && minutes > 0 && minutes < MIN_BREAK_MINUTES;
}

export function clampBreakMinutes(value: number): number {
  const rounded = Math.round(value);
  if (rounded <= 0) return 0;
  return Math.min(MAX_BREAK_MINUTES, rounded);
}

export function parseBreakDurationFields(
  hoursText: string,
  minutesText: string,
  fallbackTotalMinutes: number
): number {
  const parsedHours = parseInt(hoursText, 10);
  const parsedMinutes = parseInt(minutesText, 10);
  if (Number.isNaN(parsedHours) && Number.isNaN(parsedMinutes)) {
    return clampBreakMinutes(fallbackTotalMinutes);
  }

  const hours = Number.isNaN(parsedHours) ? 0 : Math.max(0, parsedHours);
  const minutes = Number.isNaN(parsedMinutes) ? 0 : Math.max(0, parsedMinutes);
  return clampBreakMinutes(hours * 60 + minutes);
}

export function parseTodayDurationFields(
  hoursText: string,
  minutesText: string,
  fallbackTotalMinutes: number
): number {
  const parsedHours = parseInt(hoursText, 10);
  const parsedMinutes = parseInt(minutesText, 10);
  if (Number.isNaN(parsedHours) && Number.isNaN(parsedMinutes)) {
    return clampTodayTotalMinutes(fallbackTotalMinutes);
  }

  const hours = Number.isNaN(parsedHours) ? 0 : Math.max(0, parsedHours);
  const minutes = Number.isNaN(parsedMinutes) ? 0 : Math.max(0, parsedMinutes);
  return clampTodayTotalMinutes(hours * 60 + minutes);
}

export function formatTodayDurationFields(totalMinutes: number): {
  hoursText: string;
  minutesText: string;
} {
  const { hours, minutes } = splitTodayTotalMinutes(totalMinutes);
  return {
    hoursText: String(hours),
    minutesText: String(minutes),
  };
}
