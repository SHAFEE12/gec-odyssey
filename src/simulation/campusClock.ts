export type TimePeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface CampusClockSnapshot {
  hour: number;
  minute: number;
  totalMinutes: number;
  period: TimePeriod;
  formatted: string;
}

/**
 * High-frequency mutable clock state (updated in useFrame without per-frame React re-renders).
 * Starts at 08:30 AM (510 minutes) for a bright, active morning campus.
 */
export const liveCampusClock = {
  totalMinutes: 8 * 60 + 30,
  timeScale: 1, // 1 = 1 game min per 2 real sec; 10 = accelerated; 60 = fast dev sweep
};

export function getTimePeriod(hour: number): TimePeriod {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 20) return 'evening';
  return 'night';
}

export function formatCampusTime(totalMinutes: number): CampusClockSnapshot {
  const wrapped = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const hour = Math.floor(wrapped / 60);
  const minute = wrapped % 60;
  const period = getTimePeriod(hour);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  const formatted = `${String(displayHour).padStart(2, '0')}:${String(minute).padStart(2, '0')} ${suffix}`;
  return { hour, minute, totalMinutes: wrapped, period, formatted };
}
