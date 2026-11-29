import type { AccountSubtype, AccountType, SystemAccountKey } from "./accounts";

export type ChartTemplateAccount = {
  code: string;
  name: string;
  type: AccountType;
  subtype: AccountSubtype;
  description?: string;
  systemKey?: SystemAccountKey;
};

/**
 * The standard chart of accounts every new company starts with. It works in any country;
 * country tax packs (phase 1, later) add their own sales tax accounts. Codes follow the
 * common 1000s–6000s layout so accountants recognise it.
 */
export const DEFAULT_CHART: readonly ChartTemplateAccount[] = [
  { code: "1000", name: "Cash on hand", type: "asset", subtype: "cash_bank" },
  {
    code: "1100",
    name: "Accounts receivable",
    type: "asset",
    subtype: "accounts_receivable",
    description: "Money customers owe you.",
    systemKey: "accounts_receivable",
  },
  {
    code: "1200",
    name: "Inventory",
    type: "asset",
    subtype: "inventory",
    description: "What your stock cost. Supplier payments go here; it goes down as units sell.",
    systemKey: "inventory",
  },
  {
    code: "1250",
    name: "Supplier deposits",
    type: "asset",
    subtype: "vendor_prepayments",
    description:
      "Paid to suppliers for goods on order. It goes down as deliveries arrive and become stock.",
    systemKey: "supplier_deposits",
  },
  { code: "1300", name: "Prepaid expenses", type: "asset", subtype: "vendor_prepayments" },
  { code: "1500", name: "Equipment", type: "asset", subtype: "fixed_assets" },
  {
    code: "1510",
    name: "Accumulated depreciation",
    type: "asset",
    subtype: "accumulated_depreciation",
  },
  {
    code: "2000",
    name: "Accounts payable",
    type: "liability",
    subtype: "accounts_payable",
    description: "Bills you haven't paid yet.",
    systemKey: "accounts_payable",
  },
  {
    code: "2500",
    name: "Due to shareholders",
    type: "liability",
    subtype: "due_to_owners",
    description: "Money owners have lent to the business or paid on its behalf.",
  },
  {
    code: "3000",
    name: "Owner contributions",
    type: "equity",
    subtype: "owner_equity",
    description: "Share capital and money owners have put into the business.",
  },
  {
    code: "3100",
    name: "Owner drawings and dividends",
    type: "equity",
    subtype: "owner_equity",
  },
  {
    code: "3050",
    name: "Opening balance equity",
    type: "equity",
    subtype: "owner_equity",
    description: "The other side of balances you started with, such as stock on hand.",
    systemKey: "opening_balance_equity",
  },
  {
    code: "3900",
    name: "Retained earnings",
    type: "equity",
    subtype: "retained_earnings",
    description: "Profits from earlier years kept in the business.",
    systemKey: "retained_earnings",
  },
  { code: "4000", name: "Sales", type: "income", subtype: "income" },
  { code: "4500", name: "Other income", type: "income", subtype: "other_income" },
  {
    code: "4900",
    name: "Gain on foreign exchange",
    type: "income",
    subtype: "fx_gain",
    systemKey: "fx_gain",
  },
  {
    code: "4990",
    name: "Uncategorized income",
    type: "income",
    subtype: "uncategorized_income",
    description: "Money in that hasn't been categorized yet.",
    systemKey: "uncategorized_income",
  },
  {
    code: "5000",
    name: "Cost of goods sold",
    type: "expense",
    subtype: "cost_of_goods_sold",
    description: "What the units you sold cost you, at FIFO cost, posted each month.",
    systemKey: "cost_of_goods_sold",
  },
  {
    code: "5050",
    name: "Inventory losses and write-offs",
    type: "expense",
    subtype: "cost_of_goods_sold",
    description: "Stock lost, damaged or disposed of (net of units found), at FIFO cost.",
    systemKey: "inventory_write_offs",
  },
  {
    code: "6000",
    name: "Advertising and marketing",
    type: "expense",
    subtype: "operating_expense",
  },
  { code: "6050", name: "Bank service charges", type: "expense", subtype: "operating_expense" },
  {
    code: "6060",
    name: "Payment processing fees",
    type: "expense",
    subtype: "payment_processing_fee",
  },
  {
    code: "6100",
    name: "Software and subscriptions",
    type: "expense",
    subtype: "operating_expense",
  },
  { code: "6150", name: "Insurance", type: "expense", subtype: "operating_expense" },
  { code: "6200", name: "Meals and entertainment", type: "expense", subtype: "operating_expense" },
  { code: "6250", name: "Office supplies", type: "expense", subtype: "operating_expense" },
  {
    code: "6300",
    name: "Professional fees",
    type: "expense",
    subtype: "operating_expense",
    description: "Accounting, legal and consulting.",
  },
  { code: "6350", name: "Rent", type: "expense", subtype: "operating_expense" },
  { code: "6400", name: "Shipping and postage", type: "expense", subtype: "operating_expense" },
  { code: "6450", name: "Phone and internet", type: "expense", subtype: "operating_expense" },
  { code: "6500", name: "Travel", type: "expense", subtype: "operating_expense" },
  { code: "6600", name: "Wages and salaries", type: "expense", subtype: "payroll_expense" },
  {
    code: "6900",
    name: "Loss on foreign exchange",
    type: "expense",
    subtype: "fx_loss",
    systemKey: "fx_loss",
  },
  {
    code: "6990",
    name: "Uncategorized expense",
    type: "expense",
    subtype: "uncategorized_expense",
    description: "Money out that hasn't been categorized yet.",
    systemKey: "uncategorized_expense",
  },
];

/**
 * System accounts made only when a company first needs them (not in the starting chart): Stripe
 * clearing and Stripe fees, the first time a Pay now payment arrives. `adoptSubtype` lets an
 * existing account of that kind take the key instead of making a new one (a "Payment processing
 * fees" account the company already has).
 */
export const ON_DEMAND_SYSTEM_ACCOUNTS: readonly (ChartTemplateAccount & {
  systemKey: SystemAccountKey;
  adoptSubtype?: AccountSubtype;
})[] = [
  {
    code: "1060",
    name: "Stripe clearing",
    type: "asset",
    subtype: "money_in_transit",
    description:
      "Card payments taken through Pay now, until Stripe pays them out to your bank. It returns to zero as each payout is matched to its deposit.",
    systemKey: "stripe_clearing",
  },
  {
    code: "6065",
    name: "Stripe fees",
    type: "expense",
    subtype: "payment_processing_fee",
    description: "Stripe's processing fees and the Bookalyze platform fee on Pay now payments.",
    systemKey: "stripe_fees",
    adoptSubtype: "payment_processing_fee",
  },
  {
    code: "4050",
    name: "Sales discounts",
    type: "income",
    subtype: "discount",
    description:
      "Early-payment discounts customers took. It lowers your sales (a negative income account).",
    systemKey: "sales_discounts",
    adoptSubtype: "discount",
  },
];

/** The template for a system account: the starting chart's, or an on-demand one. */
export function systemAccountTemplate(key: SystemAccountKey) {
  return (
    DEFAULT_CHART.find((a) => a.systemKey === key) ??
    ON_DEMAND_SYSTEM_ACCOUNTS.find((a) => a.systemKey === key) ??
    null
  );
}
