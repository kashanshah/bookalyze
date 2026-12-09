/**
 * Bank fees taken out of a customer's payment on its way (an intermediary or receiving bank on an
 * international wire): the customer paid in full, a little less arrived. "Settle the rest as bank
 * fees" books the difference as a bank charge (Dr the chosen expense account, Cr Accounts
 * receivable) and the invoice is paid. Its payment row has the method `bank_fee`.
 */

/** Words an expense account for bank charges is usually called. */
const BANK_FEE_NAME = /\bbank\b.*\b(charges?|fees?)\b|\b(wire|transfer)\s+fees?\b/i;

/**
 * The expense account to suggest for bank fees: one named like "Bank service charges" or "Bank
 * fees" (the starting chart has "Bank service charges"), else none and the person picks.
 */
export function guessBankFeeAccount<T extends { id: string; name: string }>(
  expenseAccounts: readonly T[],
): T | null {
  return expenseAccounts.find((a) => BANK_FEE_NAME.test(a.name)) ?? null;
}

/**
 * Whether what's left on an invoice can be settled as bank fees: something has been received
 * (fees come out of a payment) and some of it is still owed.
 */
export function canSettleBankFees(input: {
  open: boolean;
  payable: boolean;
  /** Money actually received on it so far (payments, not credit notes or discounts), in units. */
  received: bigint;
  /** What's still owed, in units. */
  balance: bigint;
}): boolean {
  return input.open && input.payable && input.received > 0n && input.balance > 0n;
}
