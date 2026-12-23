import { expect, test } from "@playwright/test";
import { BROWSER } from "../playwright.config";
import { accessible, card, menu, notice, panel, search, watch } from "./helpers";

const PAGES = ["people", "teams", "my-teams", "insights", "help", "admin/overview", "admin/people", "admin/teams", "admin/import", "admin/settings"];

test.describe("accessibility", () => {
  test.describe.configure({ mode: "parallel" });
  for (const colorScheme of ["light", "dark"] as const) {
    test.describe(colorScheme, () => {
      test.use({ colorScheme });
      test("chart and details", async ({ page }) => {
        const problems = watch(page);
        await page.goto(BROWSER);
        await expect(card(page, "Sarah Chen")).toBeVisible();
        await search(page, "Priya Patel");
        await accessible(page);
        await panel(page).getByRole("tab", { name: /Teams/ }).click();
        await panel(page).getByRole("button", { name: "Edit", exact: true }).click();
        await expect(page.getByRole("dialog").getByLabel("Job title")).toBeVisible();
        await accessible(page);
        expect(problems).toEqual([]);
      });
      for (const path of PAGES) {
        test(path, async ({ page }) => {
          const problems = watch(page);
          await page.goto(`${BROWSER}/${path}`);
          await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
          await accessible(page);
          expect(problems).toEqual([]);
        });
      }
    });
  }
});

test("the chart can be used with the keyboard alone", async ({ page }) => {
  await page.goto(BROWSER);
  await expect(card(page, "Sarah Chen")).toBeVisible();
  await card(page, "Sarah Chen").focus();
  const on = () => page.evaluate(() => document.activeElement?.getAttribute("data-name") ?? "");
  await page.keyboard.press("ArrowDown");
  await expect.poll(on).not.toContain("Sarah Chen");
  const first = await on();
  await page.keyboard.press("ArrowRight");
  await expect.poll(on).not.toBe(first);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(on).toBe(first);
  // Going down opens a closed card and lands on someone inside it.
  for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.getAttribute("aria-expanded"))) !== "false"; i++) {
    const before = await on();
    await page.keyboard.press("ArrowRight");
    await expect.poll(on).not.toBe(before);
  }
  const parent = await on();
  await page.keyboard.press("ArrowDown");
  await expect.poll(on).not.toBe(parent);
  await page.keyboard.press("ArrowUp");
  await expect.poll(on).toBe(parent);
  await page.keyboard.press("Enter");
  await expect(panel(page)).toContainText(parent);
});

test("edits, plans and the choice of theme survive a reload", async ({ page }) => {
  await page.goto(BROWSER);
  await search(page, "Priya Patel");
  await panel(page).getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("dialog").getByLabel("Phone").fill("+91 80 5550 0100");
  await page.getByRole("dialog").getByLabel("Start date").fill("2019-03-04");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(notice(page)).toBeVisible();
  await menu(page, "Admin").click();
  await page.getByRole("tab", { name: "Plans" }).click();
  await page.getByRole("button", { name: "Start a plan" }).click();
  await page.getByLabel("Name").fill("Try it");
  await page.getByRole("button", { name: "Start planning" }).click();
  await expect(page.getByRole("region", { name: "Plan" })).toBeVisible();
  await page.getByRole("button", { name: /Viewing as/ }).click();
  await page.getByRole("button", { name: "Dark" }).click();
  await page.goto(`${BROWSER}/organization?person=12`);
  await expect(panel(page)).toContainText("+91 80 5550 0100");
  await expect(panel(page)).toContainText("2019");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("region", { name: "Plan" })).toHaveCount(0);
  await page.goto(`${BROWSER}/admin/plans`);
  await expect(page.getByText("Try it")).toBeVisible();
});

test("the bar under the chart opens levels, groups teams and says what is on", async ({ page }) => {
  await page.goto(BROWSER);
  const bar = page.getByRole("toolbar", { name: "Chart controls" });
  await expect(bar.getByRole("group", { name: "Levels: 2 of 6 open" })).toBeVisible();
  await bar.getByRole("button", { name: "Open 4 levels" }).click();
  await expect(bar.getByRole("group", { name: "Levels: 4 of 6 open" })).toBeVisible();
  await expect(bar.getByRole("button", { name: "Open 4 levels" })).toHaveAttribute("aria-pressed", "true");
  await bar.getByRole("button", { name: "Show only the top" }).click();
  await expect(page.locator("[data-card]")).toHaveCount(1);
  await search(page, "Lisa Chang");
  await expect(card(page, "Platform Services")).toBeVisible();
  await bar.getByRole("button", { name: "Group by team" }).click();
  await expect(card(page, "Platform Services")).toHaveCount(0);
  await bar.getByRole("button", { name: "Rearrange" }).click();
  await expect(bar.getByRole("button", { name: "Rearrange" })).toHaveAttribute("aria-pressed", "true");
  await accessible(page);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(bar.getByRole("button", { name: "Rearrange" })).toHaveAttribute("aria-pressed", "false");
});

for (const [size, viewport] of [["desktop", { width: 1440, height: 860 }], ["phone", { width: 390, height: 780 }]] as const) {
  test(`filters and page controls stay put while a table scrolls, ${size}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const [at, list, stays] of [["people", "People", ["Next page"]], ["admin/people", "People", ["Next page", "Add person"]], ["admin/teams", "Teams by manager", ["Create team"]]] as const) {
      await page.goto(`${BROWSER}/${at}`);
      const region = page.getByRole("region", { name: list, exact: true });
      await expect(region).toBeVisible();
      const fixed = [page.getByRole("heading", { level: 1 }), page.getByRole("searchbox"), ...stays.map((name) => page.getByRole("button", { name }))];
      const before = await Promise.all(fixed.map((f) => f.boundingBox()));
      await region.hover();
      await page.mouse.wheel(0, 600);
      await expect.poll(() => region.evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
      // Carrying on past the end must not start moving the page instead.
      await page.mouse.wheel(0, 20_000);
      await expect.poll(() => region.evaluate((e) => e.scrollHeight - e.clientHeight - e.scrollTop)).toBeLessThan(2);
      await page.mouse.wheel(0, 2_000);
      expect(await Promise.all(fixed.map((f) => f.boundingBox()))).toEqual(before);
      for (const f of fixed) await expect(f).toBeInViewport({ ratio: 1 });
    }
  });
}

test("finding people: teams they run, near misses, and filters that survive going away", async ({ page }) => {
  await page.goto(`${BROWSER}/people`);
  const list = page.getByRole("region", { name: "People", exact: true });
  const box = page.getByRole("searchbox");
  await box.fill("web app");
  await expect(list.getByRole("row", { name: /David Kim.*Runs Web App/ })).toBeVisible();
  await box.fill("kowalsky");
  await expect(list).toContainText("Did you mean Daniel Kowalski or Nina Kowalski?");
  await list.getByRole("button", { name: "Clear search and filters" }).click();

  await box.fill("bengaluru");
  await page.getByRole("combobox", { name: "Department" }).fill("Engineering");
  await page.getByRole("option", { name: "Engineering" }).click();
  await page.getByRole("combobox", { name: "Show" }).click();
  await page.getByRole("option", { name: "Managers of several teams" }).click();
  await expect(list.getByRole("row")).toHaveCount(4);
  await expect(page).toHaveURL(/q=bengaluru&department=Engineering&show=multi/);
  await page.getByRole("link", { name: "Teams", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Teams");
  await page.goBack();
  await expect(box).toHaveValue("bengaluru");
  await expect(list.getByRole("row")).toHaveCount(4);
  await menu(page, "People").click();
  await expect(box).toHaveValue("");
  await expect(list.getByRole("row")).toHaveCount(26);
});

test("the list and the details work together from the keyboard", async ({ page }) => {
  await page.goto(`${BROWSER}/people`);
  const row = (name: string) => page.getByRole("region", { name: "People", exact: true }).getByRole("button", { name, exact: true }).first();
  await row("Ahmed Hassan").focus();
  await page.keyboard.press("ArrowDown");
  await expect(row("Aisha Rahman")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(panel(page).getByRole("heading", { name: "Aisha Rahman" })).toBeFocused();
  await expect(page.locator("tr[aria-current=true]")).toContainText("Aisha Rahman");
  await accessible(page);
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(row("Aisha Rahman")).toBeFocused();
});

test("changing many people at once can't happen by accident", async ({ page }) => {
  await page.goto(`${BROWSER}/admin/people`);
  await page.getByLabel("Select everyone on this page").check();
  const bar = page.getByRole("region", { name: "Selected people" });
  await expect(bar).toContainText("25 selected");
  await bar.getByRole("button", { name: /^Select all \d+/ }).click();
  await page.getByRole("searchbox").fill("priya patel");
  await expect(bar).toContainText("not in this view");
  await accessible(page);

  await bar.getByRole("button", { name: "Change manager" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Move" })).toBeDisabled();
  await dialog.getByLabel(/No manager/).check();
  await expect(dialog.getByRole("button", { name: "Move" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await bar.getByRole("button", { name: "Clear selection" }).click();

  await page.getByLabel("Select Priya Patel").check();
  await bar.getByRole("button", { name: "Change department" }).click();
  await dialog.getByLabel("Department").fill("Desing");
  await expect(dialog.getByRole("button", { name: "Change department" })).toBeDisabled();
  await expect(page.getByRole("option", { name: 'Create new department "Desing"' })).toBeVisible();
  await dialog.getByLabel("Department").fill("Desi");
  await page.getByRole("option", { name: "Design", exact: true }).click();
  await dialog.getByRole("button", { name: "Change department" }).click();
  await expect(notice(page)).toBeVisible();
  await expect(page.getByRole("row", { name: /Priya Patel/ })).toContainText("Design");
});

test("two tabs stay together", async ({ page, context }) => {
  await page.goto(BROWSER);
  await search(page, "Priya Patel");
  const other = await context.newPage();
  await other.goto(`${BROWSER}/organization?person=12`);
  await panel(other).getByRole("button", { name: "Edit", exact: true }).click();
  await other.getByRole("dialog").getByLabel("Job title").fill("Head of Everything");
  await other.getByRole("button", { name: "Save" }).click();
  await expect(panel(page)).toContainText("Head of Everything");
});

test("dragging someone moves them once it is confirmed", async ({ page }) => {
  await page.goto(BROWSER);
  await search(page, "Priya Patel");
  await panel(page).getByRole("button", { name: "Close details" }).click();
  await page.getByRole("button", { name: "Rearrange" }).click();
  /** Where a card is once the chart has stopped gliding. */
  const still = async (name: string) => {
    for (let last = -1; ;) {
      const box = (await card(page, name).boundingBox())!;
      if (box.x + box.y === last) return box;
      last = box.x + box.y;
      await page.waitForTimeout(250);
    }
  };
  const drag = async (from: string, to: string) => {
    const [a, b] = [await still(from), await still(to)];
    await page.mouse.move(a.x + a.width * 0.45, a.y + a.height * 0.25);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.3, { steps: 12 });
    await page.mouse.up();
  };
  const before = await still("Priya Patel");
  await drag("Priya Patel", "Marcus Johnson");
  await expect(page.getByRole("dialog")).toContainText("Priya Patel");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect.poll(async () => (await card(page, "Priya Patel").boundingBox())!.x).toBeCloseTo(before.x, 0);
  await drag("Priya Patel", "Marcus Johnson");
  await page.getByRole("dialog").getByRole("button", { name: "Move" }).click();
  await expect(notice(page)).toContainText("Moved Priya Patel to Marcus Johnson");
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await expect(notice(page)).toContainText(/Undid|Undone/);
  // A boss dropped on someone below them is refused. Her card may be under the hint at the top, so show everything first.
  await page.getByRole("button", { name: "Fit to screen" }).click();
  await page.waitForTimeout(400);
  await drag("Emily Watson", "Priya Patel");
  await expect(notice(page)).toContainText("can't be moved below themselves");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
