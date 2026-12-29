import Papa from "papaparse";

export const FIELDS = {
  orderRef: {
    label: "Order number",
    required: true,
    names: ["order number", "order id", "order no", "sales record number", "order"],
  },
  soldOn: {
    label: "Date",
    required: true,
    names: ["sale date", "order date", "date", "paid on date", "sold on", "purchase date"],
  },
  sku: {
    label: "SKU",
    required: true,
    names: ["sku", "custom label", "custom label sku", "product code", "item number"],
  },
  name: {
    label: "Product name",
    required: false,
    names: ["item title", "item name", "product name", "title", "product"],
  },
  channel: {
    label: "Sold through",
    required: false,
    names: ["channel", "marketplace", "platform", "sales channel", "sold through"],
  },
  quantity: { label: "Quantity", required: true, names: ["quantity", "qty", "units"] },
  revenue: {
    label: "Amount paid",
    required: true,
    names: ["order total", "total price", "amount paid", "revenue", "total", "sold for", "item total"],
  },
  fees: {
    label: "Marketplace fees",
    required: false,
    names: ["fees", "marketplace fees", "total fees", "selling fees", "final value fee"],
  },
  postage: {
    label: "Postage you paid",
    required: false,
    names: ["postage cost", "shipping cost", "postage", "label cost"],
  },
} as const;

export type Field = keyof typeof FIELDS;
/** Which column of the file holds each field. Null when the file has no such column. */
export type Mapping = Record<Field, string | null>;
export type DateOrder = "dmy" | "mdy";

export interface SaleLine {
  orderRef: string;
  soldOn: string;
  sku: string;
  name: string;
  channel: string;
  quantity: number;
  revenue: number;
  fees: number;
  postage: number;
}

export interface Problem {
  line: number;
  message: string;
}

export interface Preview {
  columns: string[];
  mapping: Mapping;
  dateOrder: DateOrder | null;
  rows: number;
}

export const MAX_ROWS = 50_000;
const keys = Object.keys(FIELDS) as Field[];
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

function read(csv: string): { columns: string[]; rows: Record<string, string>[] } {
  const parsed = Papa.parse<Record<string, string>>(csv.replace(/^\uFEFF/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  return { columns: (parsed.meta.fields ?? []).filter(Boolean), rows: parsed.data };
}

/** Guesses the columns from their names, and the date order from the dates themselves. */
export function preview(csv: string): Preview {
  const { columns, rows } = read(csv);
  const free = new Set(columns);
  const mapping = Object.fromEntries(keys.map((k) => [k, null])) as Mapping;
  for (const key of keys) {
    const names: readonly string[] = FIELDS[key].names;
    // Earlier names are better matches, so "Order total" wins over "Total" when a file has both.
    const best = names.map((n) => [...free].find((c) => plain(c) === n)).find(Boolean);
    if (best) {
      mapping[key] = best;
      free.delete(best);
    }
  }
  const dates = mapping.soldOn ? rows.map((r) => r[mapping.soldOn ?? ""] ?? "") : [];
  return { columns, mapping, dateOrder: guessDateOrder(dates), rows: rows.length };
}

/** 13/02 can only be day first and 02/13 can only be month first. If no date settles it, returns null. */
export function guessDateOrder(dates: string[]): DateOrder | null {
  for (const text of dates) {
    const match = /^\s*(\d{1,2})[/.-](\d{1,2})[/.-]\d{2,4}/.exec(text);
    if (!match) continue;
    if (Number(match[1]) > 12) return "dmy";
    if (Number(match[2]) > 12) return "mdy";
  }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export function parseDate(text: string, order: DateOrder): string | null {
  const t = text.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/.exec(t);
  const named = /^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ ,-]+(\d{2}|\d{4})\b/.exec(t);
  const namedFirst = /^([A-Za-z]{3})[a-z]*[ -](\d{1,2}),?[ -](\d{2}|\d{4})\b/.exec(t);
  const numeric = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(t);
  let parts: [string | undefined, string | number | undefined, string | undefined];
  const month = (name = "") => MONTHS.indexOf(name.toLowerCase()) + 1;
  if (iso) parts = [iso[1], iso[2], iso[3]];
  else if (named) parts = [named[3], month(named[2]), named[1]];
  else if (namedFirst) parts = [namedFirst[3], month(namedFirst[1]), namedFirst[2]];
  else if (numeric)
    parts = order === "dmy" ? [numeric[3], numeric[2], numeric[1]] : [numeric[3], numeric[1], numeric[2]];
  else return null;
  const [y, m, d] = parts.map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y < 100 ? 2000 + y : y, m - 1, d));
  // Date rolls 31 February over into March, so check that nothing moved.
  return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
}

/** "£1,234.50", "1.234,50 €" and "(3.20)" to pence. Returns null when it is not clearly an amount. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/[^\d.,()-]/g, "");
  if (!/\d/.test(t)) return null;
  const negative = t.startsWith("-") || t.startsWith("(");
  const digits = t.replace(/[()-]/g, "");
  // Whichever of . and , comes last, with one or two digits after it, is the decimal mark.
  const match = /^([\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(digits);
  if (!match || (match[1] ?? "").length + (match[2] ?? "").length > 12) return null;
  const whole = (match[1] ?? "").replace(/[.,]/g, "");
  const amount = Number(whole || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return negative ? -amount : amount;
}

/** Reads every usable line, and says what is wrong with each one it leaves out. */
export function readSales(
  csv: string,
  mapping: Mapping,
  dateOrder: DateOrder,
  defaultChannel: string,
): { sales: SaleLine[]; problems: Problem[] } {
  const { rows } = read(csv);
  const missing = keys.filter((k) => FIELDS[k].required && !mapping[k]);
  if (missing.length > 0) {
    return {
      sales: [],
      problems: [
        { line: 1, message: `Choose a column for ${missing.map((k) => FIELDS[k].label).join(", ")}` },
      ],
    };
  }
  if (rows.length > MAX_ROWS) {
    return {
      sales: [],
      problems: [
        { line: 1, message: `The file has over ${MAX_ROWS.toLocaleString("en")} lines. Split it up.` },
      ],
    };
  }

  const sales: SaleLine[] = [];
  const problems: Problem[] = [];
  const firstLine = new Map<string, number>();
  rows.forEach((row, i) => {
    const line = i + 2;
    const get = (key: Field) => (mapping[key] ? (row[mapping[key]] ?? "").trim() : "");
    const wrong: string[] = [];
    const text = (key: Field, max: number) => {
      const value = get(key);
      if (!value) wrong.push(`${FIELDS[key].label} is empty`);
      if (value.length > max) wrong.push(`${FIELDS[key].label} is too long`);
      return value;
    };
    const amount = (key: Field) => {
      const value = get(key);
      if (!value && !FIELDS[key].required) return 0;
      const pence = parseAmount(value);
      if (pence === null || Math.abs(pence) > 2_000_000_000)
        wrong.push(`${FIELDS[key].label} "${value}" is not an amount`);
      return pence ?? 0;
    };

    const orderRef = text("orderRef", 100);
    const sku = text("sku", 100);
    const soldOn = parseDate(get("soldOn"), dateOrder);
    if (!soldOn) wrong.push(`Date "${get("soldOn")}" is not a date`);
    const quantity = Number(get("quantity"));
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1_000_000) {
      wrong.push(`Quantity "${get("quantity")}" is not a whole number above 0`);
    }
    const revenue = amount("revenue");
    if (revenue < 0) wrong.push("Amount paid is negative. Refunds are not supported");
    // Marketplaces disagree on whether a cost is written as 3.20 or -3.20. It is a cost either way.
    const fees = Math.abs(amount("fees"));
    const postage = Math.abs(amount("postage"));

    const id = `${orderRef}\n${sku}`;
    const first = firstLine.get(id);
    if (first !== undefined && orderRef && sku) wrong.push(`Same order and SKU as line ${first}`);
    else firstLine.set(id, line);

    if (wrong.length > 0) problems.push({ line, message: wrong.join(". ") });
    else {
      sales.push({
        orderRef,
        sku,
        soldOn: soldOn ?? "",
        quantity,
        revenue,
        fees,
        postage,
        name: get("name").slice(0, 300) || sku,
        channel: get("channel").slice(0, 60) || defaultChannel,
      });
    }
  });
  return { sales, problems };
}
