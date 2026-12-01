export const MAX_INSTALLMENTS = 12;
export const MIN_INSTALLMENT_CENTS = 2000;
export const INTEREST_FREE_INSTALLMENTS = 6;
export const MONTHLY_INTEREST_RATE = 0.0199;

export interface InstallmentOption {
  count: number;
  installmentCents: number;
  totalCents: number;
  withInterest: boolean;
}

export function installmentOption(totalCents: number, count: number): InstallmentOption {
  if (count <= INTEREST_FREE_INSTALLMENTS) {
    return { count, installmentCents: Math.floor(totalCents / count), totalCents, withInterest: false };
  }
  const rate = MONTHLY_INTEREST_RATE;
  const installmentCents = Math.ceil((totalCents * rate) / (1 - (1 + rate) ** -count));
  return { count, installmentCents, totalCents: installmentCents * count, withInterest: true };
}

export function installmentOptions(totalCents: number): InstallmentOption[] {
  const max = Math.max(1, Math.min(MAX_INSTALLMENTS, Math.floor(totalCents / MIN_INSTALLMENT_CENTS)));
  return Array.from({ length: max }, (_, index) => installmentOption(totalCents, index + 1));
}
