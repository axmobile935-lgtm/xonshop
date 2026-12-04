/**
 * Integer-only monetary helpers.
 * All USD values are stored in integer cents (e.g. $20.00 -> 2000).
 * All UZS values are stored in integer so'm (e.g. 241000).
 */

export function usdCentsToUzs(cents: number, rateUzsPerUsd: number): number {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new Error(`Invalid USD cents amount: ${cents}`);
  }
  if (!Number.isInteger(rateUzsPerUsd) || rateUzsPerUsd <= 0) {
    throw new Error(`Invalid UZS exchange rate: ${rateUzsPerUsd}`);
  }
  // Round to nearest 1000 so'm or exact integer so'm:
  // Exact integer math: Math.round((cents * rateUzsPerUsd) / 100)
  return Math.round((cents * rateUzsPerUsd) / 100);
}

export function calcLineTotalMinor(unitPriceMinor: number, quantity: number): number {
  if (!Number.isInteger(unitPriceMinor) || unitPriceMinor < 0) {
    throw new Error(`Invalid unitPriceMinor: ${unitPriceMinor}`);
  }
  if (!Number.isInteger(quantity) || quantity < 0) {
    throw new Error(`Invalid quantity: ${quantity}`);
  }
  return unitPriceMinor * quantity;
}

export function formatUsd(cents: number): string {
  const dollars = cents / 100;
  if (Number.isInteger(dollars)) {
    return `${dollars}$`;
  }
  return `${dollars.toFixed(2)}$`;
}

export function formatUzs(amount: number): string {
  return `${Math.round(amount).toLocaleString('ru-RU').replace(/,/g, ' ')} so'm`;
}
