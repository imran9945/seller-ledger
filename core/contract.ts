import { z } from "zod";
import { FIELDS, type Field } from "./csv.ts";
import { daysBetween } from "./ledger.ts";

export const CURRENCIES = ["GBP", "USD", "EUR", "AUD", "CAD", "PKR", "SAR", "AED"] as const;
export const EXPENSE_KINDS = [
  "Packaging",
  "Advertising",
  "Subscriptions",
  "Rent and storage",
  "Travel",
  "Other",
] as const;

const day = z.iso.date();
const pence = z.int().min(0).max(2_000_000_000);

export const Range = z
  .object({ from: day, to: day, channel: z.string().max(60).optional() })
  .refine((r) => r.from <= r.to, "from must not be after to")
  .refine((r) => daysBetween(r.from, r.to) <= 3_660, "choose ten years or less");
export const LogIn = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });
export const SignUp = LogIn.extend({
  password: z.string().min(10, "Use at least 10 characters").max(200),
  currency: z.enum(CURRENCIES),
});
export const ProductChange = z
  .object({
    unitCost: pence.nullable().optional(),
    stock: z.int().min(0).max(10_000_000).nullable().optional(),
  })
  .strict();
export const NewExpense = z.object({
  spentOn: day,
  category: z.enum(EXPENSE_KINDS),
  note: z.string().max(200),
  amount: pence.min(1),
});
const column = z.string().max(200).nullable();
export const Import = z.object({
  csv: z.string().min(1).max(10_000_000),
  mapping: z.object(
    Object.fromEntries(Object.keys(FIELDS).map((k) => [k, column])) as Record<Field, typeof column>,
  ),
  dateOrder: z.enum(["dmy", "mdy"]),
  channel: z.string().trim().min(1).max(60),
});

export type User = { email: string; currency: string };
export type ImportResult = { added: number; updated: number; problems: { line: number; message: string }[] };
