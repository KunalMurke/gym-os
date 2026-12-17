export type DurationUnit = "days" | "months" | "years";

/**
 * Returns today's local date in YYYY-MM-DD format.
 */
export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Calendar-aware end date calculation (e.g. Jan 31 + 1 month -> Feb 28/29).
 */
export function addCalendarDuration(
  startDateIso: string,
  value: number,
  unit: DurationUnit
): string {
  const [yStr, mStr, dStr] = startDateIso.split("-");
  const y = Number(yStr);
  const m = Number(mStr) - 1;
  const d = Number(dStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return startDateIso;
  }

  const dt = new Date(Date.UTC(y, m, d));
  if (unit === "days") {
    dt.setUTCDate(dt.getUTCDate() + value);
  } else if (unit === "months") {
    const targetMonth = dt.getUTCMonth() + value;
    const origDay = dt.getUTCDate();
    dt.setUTCDate(1);
    dt.setUTCMonth(targetMonth);
    const maxDay = new Date(
      Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)
    ).getUTCDate();
    dt.setUTCDate(Math.min(origDay, maxDay));
  } else {
    const targetYear = dt.getUTCFullYear() + value;
    const origMonth = dt.getUTCMonth();
    const origDay = dt.getUTCDate();
    dt.setUTCDate(1);
    dt.setUTCFullYear(targetYear, origMonth);
    const maxDay = new Date(
      Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)
    ).getUTCDate();
    dt.setUTCDate(Math.min(origDay, maxDay));
  }

  const outY = dt.getUTCFullYear();
  const outM = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const outD = String(dt.getUTCDate()).padStart(2, "0");
  return `${outY}-${outM}-${outD}`;
}

/**
 * Early renewal starts the day after current expiry; late renewal starts today.
 */
export function computeRenewalStartDate(
  currentEndDate: string | null,
  today: string = todayIsoDate()
): string {
  if (!currentEndDate) return today;
  if (currentEndDate >= today) {
    return addCalendarDuration(currentEndDate, 1, "days");
  }
  return today;
}
