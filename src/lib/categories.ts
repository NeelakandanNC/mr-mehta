export const EXPENSE_CATEGORIES = [
  "food",
  "groceries",
  "fuel",
  "transport",
  "shopping",
  "bills",
  "rent",
  "health",
  "education",
  "entertainment",
  "travel",
  "family",
  "personal_care",
  "fees_and_charges",
  "other",
] as const;

export const INCOME_CATEGORIES = [
  "salary",
  "freelance",
  "rent",
  "interest",
  "dividend",
  "gift",
  "other",
] as const;

export const METHODS = [
  "cash",
  "upi",
  "credit_card",
  "debit_card",
  "net_banking",
  "wallet",
] as const;

export type Method = (typeof METHODS)[number];

const LABELS: Record<string, string> = {
  upi: "UPI",
  personal_care: "Personal care",
  fees_and_charges: "Fees and charges",
  unspecified: "Payment not given",
};

export function label(key: string): string {
  return LABELS[key] ?? (key.charAt(0).toUpperCase() + key.slice(1)).replaceAll("_", " ");
}
