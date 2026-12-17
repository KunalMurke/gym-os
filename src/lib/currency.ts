/**
 * Integer-paise currency formatting utilities for INR.
 * All financial values in GYM OS are stored and computed in integer paise (100 paise = ₹1).
 */

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

const inrPreciseFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats an integer paise amount as Indian Rupees (e.g. 28450000 -> "₹2,84,500").
 */
export function formatInrFromPaise(paise: number, showDecimals = false): string {
  const safePaise = Math.trunc(paise);
  const wholeRupees = Math.trunc(safePaise / 100);
  const remainderPaise = Math.abs(safePaise % 100);

  if (!showDecimals && remainderPaise === 0) {
    return inrFormatter.format(wholeRupees);
  }

  return inrPreciseFormatter.format(safePaise / 100);
}

/**
 * Formats integer paise into compact Indian notation (K / L / Cr) for dense charts.
 */
export function formatCompactInrFromPaise(paise: number): string {
  const rupees = Math.trunc(paise / 100);
  const absRupees = Math.abs(rupees);
  const sign = rupees < 0 ? "-" : "";

  if (absRupees >= 10_000_000) {
    return `${sign}₹${(absRupees / 10_000_000).toFixed(2)}Cr`;
  }
  if (absRupees >= 100_000) {
    return `${sign}₹${(absRupees / 100_000).toFixed(2)}L`;
  }
  if (absRupees >= 1_000) {
    return `${sign}₹${(absRupees / 1_000).toFixed(1)}K`;
  }
  return `${sign}₹${absRupees}`;
}

/**
 * Converts integer paise to truncated whole rupees for chart axes.
 */
export function paiseToWholeRupees(paise: number): number {
  return Math.trunc(paise / 100);
}
