import type { SaleLine } from "../../core/csv.ts";
import { addDays, type Expense } from "../../core/ledger.ts";

/** An invented shop, for the demo and the example file. The seed is fixed, so it only moves with the date. */
const PRODUCTS = [
  {
    sku: "MUG-BLU",
    name: "Stoneware mug, blue",
    price: 1_299,
    cost: 385,
    postage: 339,
    daily: 1.9,
    stock: 41,
  },
  { sku: "LMP-DSK", name: "Folding desk lamp", price: 2_450, cost: 890, postage: 419, daily: 1.1, stock: 9 },
  { sku: "CSE-15M", name: "Phone case, clear", price: 799, cost: 95, postage: 165, daily: 2.6, stock: 212 },
  { sku: "BAG-TOT", name: "Canvas tote bag", price: 1_150, cost: 310, postage: 255, daily: 1.0, stock: 64 },
  {
    sku: "PLT-SET",
    name: "Side plates, set of four",
    price: 1_899,
    cost: 1_080,
    postage: 595,
    daily: 0.7,
    stock: 18,
  },
  { sku: "CBL-USB", name: "USB-C cable, 2 m", price: 649, cost: 120, postage: 125, daily: 1.7, stock: 150 },
  {
    sku: "CLK-WAL",
    name: "Wall clock, oak",
    price: 3_200,
    cost: null,
    postage: 525,
    daily: 0.4,
    stock: null,
  },
];
const CHANNELS = [
  { name: "eBay", weight: 0.62, bp: 1_190, flat: 40 },
  { name: "Etsy", weight: 0.27, bp: 1_050, flat: 36 },
  { name: "Own shop", weight: 0.11, bp: 290, flat: 30 },
];

export function sample(today: string, days = 180) {
  let state = 7;
  const random = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  const sales: SaleLine[] = [];
  let order = 1_000;
  for (let d = days - 1; d >= 0; d--) {
    const soldOn = addDays(today, -d);
    const weekend = [0, 6].includes(new Date(soldOn).getUTCDay()) ? 1.4 : 1;
    const growth = 1 + 0.5 * (1 - d / days);
    for (const p of PRODUCTS) {
      let expected = p.daily * 0.75 * weekend * growth;
      while (random() < expected) {
        expected -= 1;
        const pick = random();
        const channel = pick < 0.62 ? CHANNELS[0] : pick < 0.89 ? CHANNELS[1] : CHANNELS[2];
        if (!channel) continue;
        const quantity = random() < 0.12 ? 2 : 1;
        const revenue = p.price * quantity;
        sales.push({
          orderRef: `S${order++}`,
          soldOn,
          sku: p.sku,
          name: p.name,
          channel: channel.name,
          quantity,
          revenue,
          fees: Math.round((revenue * channel.bp) / 10_000) + channel.flat,
          postage: p.postage,
        });
      }
    }
  }
  const expenses: Omit<Expense, "id">[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const spentOn = addDays(today, -d);
    if (spentOn.endsWith("-03"))
      expenses.push({ spentOn, category: "Packaging", note: "Boxes and tape", amount: 4_860 });
    if (spentOn.endsWith("-12"))
      expenses.push({ spentOn, category: "Subscriptions", note: "Label software", amount: 1_500 });
    if (spentOn.endsWith("-20"))
      expenses.push({ spentOn, category: "Advertising", note: "Promoted listings", amount: 7_250 });
  }
  return { products: PRODUCTS, sales, expenses };
}
