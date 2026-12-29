import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^You kept £[\d,]+ of £[\d,]+$/, {
    timeout: 20_000,
  });
});

test("the parts add up to the sales", async ({ page }) => {
  const pounds = (text: string) => Number(text.replace(/[^\d.-]/g, ""));
  const parts = await page
    .locator(".parts dd")
    .evaluateAll((all) => all.map((d) => d.firstChild?.textContent ?? ""));
  const title = (await page.getByRole("heading", { level: 1 }).textContent()) ?? "";
  const sales = pounds(title.split(" of ")[1] ?? "");
  // Each part is rounded to a pound, so allow one pound for each.
  expect(Math.abs(parts.map(pounds).reduce((a, b) => a + b, 0) - sales)).toBeLessThanOrEqual(5);
});

test("a missing cost can be filled in, and the warning goes away", async ({ page }) => {
  await page.getByRole("link", { name: "Add the missing cost" }).click();
  await expect(page.getByText("Needs a cost")).toBeVisible();
  await page.getByLabel("Cost of Wall clock, oak").fill("14.50");
  await page.getByLabel("Cost of Wall clock, oak").press("Enter");
  await expect(page.getByText("Needs a cost")).toBeHidden();
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByText("You kept")).toBeVisible();
  await expect(page.getByText(/has no cost/)).toBeHidden();
});

test("a mistake in a cell is explained and not saved", async ({ page }) => {
  await page.getByRole("link", { name: "Stock" }).click();
  const cell = page.getByLabel("Stock of Folding desk lamp");
  await cell.fill("lots");
  await cell.press("Enter");
  await expect(page.getByText("Use a whole number")).toBeVisible();
  await cell.press("Escape");
  await expect(cell).toHaveValue("9");
});

test("imports a file, shows what is wrong with it, and doesn't count it twice", async ({ page }) => {
  await page.getByRole("link", { name: "Import" }).click();
  const csv =
    "Order ID,Order date,SKU,Title,Qty,Total,Fees\nX1,2026-01-31,NEW,Teapot,1,£20.00,2.10\nX2,2026-01-31,NEW,Teapot,none,£20.00,2.10\n";
  for (const outcome of ["Added 1 order line, updated 0.", "Added 0 order lines, updated 1."]) {
    await page
      .locator('input[type="file"]')
      .setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await expect(page.getByText('Line 3: Quantity "none" is not a whole number above 0')).toBeVisible();
    await page.getByRole("button", { name: "Import 1 order line" }).click();
    await expect(page.getByText(outcome)).toBeVisible();
  }
});

test("adds and deletes an expense", async ({ page }) => {
  await page.getByRole("link", { name: "Expenses" }).click();
  await page.getByLabel("Amount").fill("12.34");
  await page.getByLabel("Note").fill("Bubble wrap");
  await page.getByRole("button", { name: "Add expense" }).click();
  const row = page.getByRole("row", { name: /Bubble wrap/ });
  await expect(row).toContainText("£12.34");
  await row.getByRole("button", { name: /Delete/ }).click();
  await expect(row).toBeHidden();
});

test("the chart can be read with the keyboard", async ({ page }) => {
  await page.getByRole("img", { name: /Sales and money kept/ }).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".tip")).toContainText(/Sales £[\d,]+/);
  await page.keyboard.press("Escape");
  await expect(page.locator(".tip")).toBeHidden();
});

test("every screen is accessible and fits its window", async ({ page }) => {
  for (const name of ["Overview", "Products", "Stock", "Expenses", "Import"]) {
    await page.getByRole("link", { name, exact: true }).click();
    await expect(page.locator("main h1")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      name,
    ).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      name,
    ).toBeLessThanOrEqual(0);
  }
});
