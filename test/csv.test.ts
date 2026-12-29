import { describe, expect, it } from "vitest";
import { guessDateOrder, parseAmount, parseDate, preview, readSales, type Mapping } from "../core/csv.ts";

describe("preview", () => {
  it("finds the columns whatever they are called", () => {
    const csv =
      "Sale Date,Order Number,Custom label (SKU),Item Title,Qty,Total price\n13/02/2026,1,A,Mug,1,5\n";
    expect(preview(csv)).toEqual({
      columns: ["Sale Date", "Order Number", "Custom label (SKU)", "Item Title", "Qty", "Total price"],
      mapping: {
        orderRef: "Order Number",
        soldOn: "Sale Date",
        sku: "Custom label (SKU)",
        name: "Item Title",
        channel: null,
        quantity: "Qty",
        revenue: "Total price",
        fees: null,
        postage: null,
      },
      dateOrder: "dmy",
      rows: 1,
    });
  });

  it("prefers the more exact name when two columns could match", () => {
    expect(preview("total,order total\n1,2\n").mapping.revenue).toBe("order total");
  });

  it("does not guess the date order when no date settles it", () => {
    expect(guessDateOrder(["01/02/2026", "03/04/2026"])).toBeNull();
    expect(guessDateOrder(["01/02/2026", "02/13/2026"])).toBe("mdy");
  });
});

describe("parseDate", () => {
  it.each([
    ["2026-02-13", "dmy", "2026-02-13"],
    ["2026-02-13T10:00:00Z", "dmy", "2026-02-13"],
    ["03/04/2026", "dmy", "2026-04-03"],
    ["03/04/2026", "mdy", "2026-03-04"],
    ["3.4.26", "dmy", "2026-04-03"],
    ["13-Feb-26", "mdy", "2026-02-13"],
    ["Feb 13, 2026", "dmy", "2026-02-13"],
    ["29/02/2028", "dmy", "2028-02-29"],
    ["31/02/2026", "dmy", null],
    ["02/13/2026", "dmy", null],
    ["yesterday", "dmy", null],
    ["", "dmy", null],
  ] as const)("%s (%s)", (text, order, expected) => expect(parseDate(text, order)).toBe(expected));
});

describe("parseAmount", () => {
  it.each([
    ["12.50", 1_250],
    ["£1,234.50", 123_450],
    ["1.234,50 €", 123_450],
    ["1,234", 123_400],
    ["12,5", 1_250],
    ["AU $7", 700],
    ["-3.20", -320],
    ["(3.20)", -320],
    [".99", 99],
    ["1,234,567.89", 123_456_789],
    ["free", null],
    ["", null],
  ])("%s", (text, expected) => expect(parseAmount(text)).toBe(expected));
});

describe("readSales", () => {
  const mapping = Object.fromEntries(
    ["orderRef", "soldOn", "sku", "name", "channel", "quantity", "revenue", "fees", "postage"].map((k) => [
      k,
      k,
    ]),
  ) as Mapping;
  const header = "orderRef,soldOn,sku,name,channel,quantity,revenue,fees,postage\n";
  const read = (rows: string) => readSales(header + rows, mapping, "dmy", "eBay");

  it("fills gaps and treats fees as costs whichever sign they have", () => {
    expect(read('1,2026-01-05,MUG,"Mug, blue",,2,10.00,-1.36,3.20\n').sales).toEqual([
      {
        orderRef: "1",
        soldOn: "2026-01-05",
        sku: "MUG",
        name: "Mug, blue",
        channel: "eBay",
        quantity: 2,
        revenue: 1_000,
        fees: 136,
        postage: 320,
      },
    ]);
  });

  it("keeps good lines and explains bad ones by line number", () => {
    const { sales, problems } = read(
      "1,2026-01-05,MUG,,,1,10,,\n1,2026-01-05,MUG,,,1,10,,\n2,soon,,,,0,abc,,\n3,2026-01-05,MUG,,,1,-10,,\n",
    );
    expect(sales).toHaveLength(1);
    expect(problems).toEqual([
      { line: 3, message: "Same order and SKU as line 2" },
      {
        line: 4,
        message:
          'SKU is empty. Date "soon" is not a date. Quantity "0" is not a whole number above 0. Amount paid "abc" is not an amount',
      },
      { line: 5, message: "Amount paid is negative. Refunds are not supported" },
    ]);
  });

  it("asks for columns that were not chosen", () => {
    expect(readSales(header, { ...mapping, sku: null }, "dmy", "eBay").problems[0]?.message).toBe(
      "Choose a column for SKU",
    );
  });
});
