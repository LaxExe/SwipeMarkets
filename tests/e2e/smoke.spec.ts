import { expect, test } from "@playwright/test";

test("Phase 0 shell loads with 5 tabs, Sample data badge, and signed device cookie", async ({
  page,
  context,
}) => {
  await page.goto("/");

  await expect(page.getByTestId("sample-data-badge")).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Primary navigation" });
  for (const label of ["For You", "Explore", "News", "Sports", "Profile"]) {
    await expect(nav.getByRole("link", { name: label })).toBeVisible();
  }

  const cookies = await context.cookies();
  const did = cookies.find((c) => c.name === "sm_did");
  expect(did).toBeTruthy();
  expect(did!.value).toContain(".");

  // Navigate across tabs
  await nav.getByRole("link", { name: "Explore" }).click();
  await expect(page).toHaveURL(/\/explore/);
  await expect(page.getByRole("heading", { name: "Explore" })).toBeVisible();

  await nav.getByRole("link", { name: "Sports" }).click();
  await expect(page).toHaveURL(/\/sports/);
});
