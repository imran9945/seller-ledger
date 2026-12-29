import { expect, test } from "@playwright/test";

test("a new seller signs up, imports orders, adds a cost and comes back later", async ({ page, context }) => {
  const email = `seller-${Date.now()}@example.com`;
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account instead" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("a long enough password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "No sales in this period" })).toBeVisible();

  await page.getByRole("link", { name: "import your orders" }).click();
  const day = new Date().toISOString().slice(0, 10);
  const csv = `Order ID,Order date,SKU,Title,Qty,Total,Fees\n1,${day},MUG,Mug,2,30.00,4.00\n`;
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: "o.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await page.getByRole("button", { name: "Import 1 order line" }).click();
  await page.getByRole("link", { name: "Add what your products cost" }).click();
  await page.getByLabel("Cost of Mug").fill("3");
  await page.getByLabel("Cost of Mug").press("Enter");
  await expect(page.getByRole("cell", { name: "£20.00" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await context.clearCookies();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("wrong password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toHaveText("The email or password is wrong");
  await page.getByLabel("Password").fill("a long enough password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("heading", { name: "You kept £20 of £30" })).toBeVisible();
});
