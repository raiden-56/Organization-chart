import { execFileSync } from "node:child_process";
import { expect, test } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import { DATA_DIR, SERVER, SETUP_CODE } from "../playwright.config";
import { accessible, card, menu, more, notice, panel, pick, search, watch } from "./helpers";

test.describe.configure({ mode: "serial" });

let admin: Page;
let manager: Page;
const problems: string[][] = [];
const open = async (browser: Browser) => {
  const p = await (await browser.newContext()).newPage();
  problems.push(watch(p));
  return p;
};

test.beforeAll(async ({ browser }) => {
  admin = await open(browser);
  manager = await open(browser);
});
test.afterAll(async () => {
  await admin.context().close();
  await manager.context().close();
});

test("the first person sets it up", async () => {
  await admin.goto(SERVER);
  await expect(admin.getByRole("heading", { name: "Set up your organization chart" })).toBeVisible();
  await accessible(admin);
  await admin.getByLabel("Setup code").fill("wrong");
  await admin.getByLabel("Organization name").fill("Northwind");
  await admin.getByLabel("Your name").fill("Asha Rao");
  await admin.getByLabel("Your job title").fill("People Operations");
  await admin.getByLabel("Your work email").fill("asha@example.com");
  await admin.getByLabel("Choose a password").fill("lantern orbit velvet");
  await admin.getByLabel("Fill it with a sample company").check();
  await admin.getByRole("button", { name: "Create organization" }).click();
  await expect(admin.getByRole("alert")).toContainText("setup code isn't right");
  await admin.getByLabel("Setup code").fill(SETUP_CODE);
  await admin.getByRole("button", { name: "Create organization" }).click();
  await expect(menu(admin, "Admin")).toBeVisible();
  await expect(card(admin, "Sarah Chen")).toBeVisible();
});

test("a manager gets a link, chooses a password and signs in", async () => {
  await admin.goto(`${SERVER}/admin/access`);
  await admin.getByRole("searchbox").fill("Priya Patel");
  await admin.getByRole("button", { name: "Create link", exact: true }).click();
  const link = await admin.getByRole("dialog").getByLabel("Link", { exact: true }).inputValue();
  await accessible(admin);
  await admin.getByRole("button", { name: "Done" }).click();
  await accessible(admin);

  await manager.goto(`${SERVER}/people`);
  await expect(manager.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await accessible(manager);
  await manager.goto(link);
  await manager.reload();
  await expect(manager.getByRole("heading", { name: "Welcome, Priya Patel" })).toBeVisible();
  await manager.getByLabel("New password").fill("copper window ladder");
  await manager.getByLabel("Same password again").fill("copper window ladder");
  await manager.getByRole("button", { name: "Save and sign in" }).click();
  await expect(menu(manager, "My teams")).toBeVisible();
  await expect(menu(manager, "Admin")).toHaveCount(0);
  expect(manager.url()).not.toContain("invite");
});

test("one person's edit appears for the other without reloading", async () => {
  await search(manager, "Priya Patel");
  await expect(panel(manager)).toContainText("Priya Patel");
  await admin.goto(`${SERVER}/organization?person=12`);
  await panel(admin).getByRole("button", { name: "Edit", exact: true }).click();
  await admin.getByRole("dialog").getByLabel("Job title").fill("Director of Platforms");
  await admin.getByRole("button", { name: "Save" }).click();
  await expect(notice(admin)).toContainText("Priya Patel");
  await expect(panel(manager)).toContainText("Director of Platforms");
  expect(admin.url()).not.toContain("person=");
});

test("a request goes to the admin and the answer comes back", async () => {
  await menu(manager, "My teams").click();
  await manager.getByRole("button", { name: "Ask to add someone" }).click();
  await manager.getByRole("dialog").getByLabel("Full name").fill("Noor Haddad");
  await manager.getByRole("dialog").getByLabel("Job title").fill("Backend Engineer");
  await manager.getByRole("button", { name: /Send/ }).click();
  await expect(manager.getByRole("dialog")).toHaveCount(0);
  await admin.goto(`${SERVER}/admin/requests`);
  await expect(admin.getByText("Noor Haddad")).toBeVisible();
  await accessible(admin);
  await admin.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByText("No requests waiting")).toBeVisible();
  await expect(manager.getByText("Noor Haddad").first()).toBeVisible();
  await expect(manager.getByText("Approved", { exact: true })).toBeVisible();
});

test("a plan stays private until it is published", async () => {
  await admin.goto(`${SERVER}/admin/plans`);
  await accessible(admin);
  await admin.getByRole("button", { name: "Start a plan" }).click();
  await admin.getByLabel("Name").fill("Spring reorganization");
  await admin.getByRole("button", { name: "Start planning" }).click();
  await expect(admin.getByRole("region", { name: "Plan" })).toContainText("Spring reorganization");
  await search(admin, "Noor Haddad");
  await panel(admin).getByRole("button", { name: "Move" }).click();
  await pick(admin, "New manager", "Sarah Chen");
  await admin.getByRole("dialog").getByRole("button", { name: "Move" }).click();
  await expect(admin.getByRole("button", { name: "Review 1 change" })).toBeVisible();
  await expect(card(admin, "Noor Haddad").getByText("Moved")).toBeVisible();

  // Meanwhile the live chart moves on.
  await manager.getByRole("button", { name: /Your account/ }).click();
  await manager.getByRole("button", { name: "Edit your profile" }).click();
  await manager.getByLabel("Phone").fill("+1 555 0100");
  await manager.getByLabel("Photo", { exact: true }).setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64") });
  await expect(manager.getByRole("button", { name: "Remove photo" })).toBeVisible();
  await manager.getByRole("button", { name: "Save" }).click();
  await expect(notice(manager)).toBeVisible();
  // The photo itself isn't sent around with the chart, only its address.
  await search(manager, "Priya Patel");
  const photo = panel(manager).locator("img").first();
  await expect(photo).toHaveAttribute("src", /^\/api\/photos\//);
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(160);
  await search(manager, "Noor Haddad");
  await expect(panel(manager)).toContainText("Priya Patel");

  await admin.getByRole("button", { name: "Review 1 change" }).click();
  await expect(admin.getByText("The live chart has had 1 change since")).toBeVisible();
  await accessible(admin);
  await admin.getByRole("button", { name: "Bring them in" }).click();
  await expect(admin.getByText("The live chart has had")).toHaveCount(0);
  await admin.getByRole("button", { name: "Publish" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await expect(admin.getByRole("region", { name: "Plan" })).toHaveCount(0);
  await expect(panel(manager)).toContainText("Sarah Chen");
  await search(admin, "Priya Patel");
  await expect(panel(admin)).toContainText("+1 555 0100");
});

test("changes can be undone and the past looked at", async () => {
  await admin.goto(`${SERVER}/admin/history`);
  await accessible(admin);
  await admin.getByRole("button", { name: "Undo" }).first().click();
  await expect(panel(manager)).toContainText("Priya Patel");
  const yesterday = new Date(Date.now() - 86_400_000);
  await admin.getByLabel("See the chart on").fill(`${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`);
  await admin.getByRole("button", { name: "Show", exact: true }).click();
  await expect(admin.getByRole("region", { name: "Looking back" })).toBeVisible();
  await admin.getByRole("combobox", { name: "Search people and teams" }).fill("Noor");
  await expect(admin.getByText("Nobody and no team matches")).toBeVisible();
  await admin.getByRole("combobox", { name: "Search people and teams" }).fill("");
  await admin.getByRole("button", { name: "Compare with today" }).click();
  await expect(admin.getByRole("heading", { name: "Joining (1)" })).toBeVisible();
  await accessible(admin);
  await admin.getByRole("button", { name: "Back to today" }).click();
  await expect(menu(admin, "Admin")).toBeVisible();
});

test("an older change can be undone from its details", async () => {
  await admin.goto(`${SERVER}/organization`);
  for (const [name, title] of [["Lisa Chang", "Staff Developer"], ["James Wilson", "Staff Engineer"]]) {
    await search(admin, name);
    await panel(admin).getByRole("button", { name: "Edit", exact: true }).click();
    await admin.getByRole("dialog").getByLabel("Job title").fill(title);
    await admin.getByRole("dialog").getByRole("button", { name: "Save" }).click();
    await expect(notice(admin)).toContainText(`Edited ${name}`);
  }
  await admin.goto(`${SERVER}/admin/history`);
  await admin.getByRole("button", { name: "Details" }).nth(1).click();
  await expect(admin.getByRole("button", { name: "Undo" })).toHaveCount(2);
  await accessible(admin);
  await admin.getByRole("button", { name: "Undo" }).nth(1).click();
  await expect(notice(admin)).toContainText("Undone: Edited Lisa Chang");
  await search(admin, "James Wilson");
  await expect(panel(admin)).toContainText("Staff Engineer");
});

test("a file from another system is imported for everyone", async () => {
  await admin.goto(`${SERVER}/admin/import`);
  await admin.getByTestId("import-file").setInputFiles({
    name: "hr.csv", mimeType: "text/csv",
    buffer: Buffer.from("Emp No,Employee Name,Work Email,Designation,Department,Supervisor\n5001,Meera Joshi,meera@example.com,Data Engineer,Engineering,Priya Patel\n"),
  });
  await admin.getByRole("button", { name: "Review changes" }).click();
  await expect(admin.getByRole("tab", { name: "Added (1)" })).toBeVisible();
  await admin.getByRole("button", { name: "Save to chart" }).click();
  await expect(notice(admin)).toContainText("Imported hr.csv");
  await search(manager, "Meera Joshi");
  await expect(panel(manager)).toContainText("Data Engineer");
});

test("removing access signs someone out at once", async () => {
  await admin.goto(`${SERVER}/admin/access`);
  await admin.getByRole("searchbox").fill("Priya Patel");
  await admin.getByRole("button", { name: "Remove access" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Remove access" }).click();
  await expect(manager.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await manager.getByLabel("Email").fill("priya.patel@example.com");
  await manager.getByLabel("Password").fill("copper window ladder");
  await manager.getByRole("button", { name: "Sign in" }).click();
  await expect(manager.getByRole("alert")).toContainText("don't match");
});

test("removing someone from the chart works through the menu", async () => {
  await admin.goto(`${SERVER}/organization`);
  await search(admin, "Noor Haddad");
  await more(admin, "Remove");
  await expect(admin.getByRole("dialog")).toContainText("also ends their access");
  await admin.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
  await expect(notice(admin)).toContainText("Noor Haddad");
});

test("an admin who forgot their password gets a link from the server's command line", async ({ browser }) => {
  const env = { ...process.env, PORT: "4301", BASE_URL: SERVER, DATA_DIR };
  const cli = (...args: string[]) => execFileSync("node", ["dist-server/index.js", "admin-link", ...args], { env, encoding: "utf8", stdio: "pipe" });
  expect(() => cli("priya.patel@example.com")).toThrow(/isn't an admin[^]*asha@example\.com/);
  const link = /http\S+/.exec(cli())![0];
  const page = await open(browser);
  await page.goto(link);
  await page.getByLabel("New password").fill("harbour violin maple");
  await page.getByLabel("Same password again").fill("harbour violin maple");
  await page.getByRole("button", { name: "Save and sign in" }).click();
  await expect(menu(page, "Admin")).toBeVisible();
  await expect(admin.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.context().close();
});

test("nothing went wrong in the background", () => {
  expect(problems.flat()).toEqual([]);
});
