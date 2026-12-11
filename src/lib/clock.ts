/**
 * Single source of "now" so tests can pin the date. Calendar dates are Indian Standard Time:
 * a departure on "2026-12-18" means 18 December in India, wherever the server runs.
 */
export const clock = {
  now: () => new Date(),
};

const IST_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date in India as "YYYY-MM-DD". */
export function todayIso() {
  return IST_DATE.format(clock.now());
}

export function secondsFromNow(seconds: number) {
  return new Date(clock.now().getTime() + seconds * 1000);
}
