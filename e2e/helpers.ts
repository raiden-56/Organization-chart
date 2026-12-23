import { AxeBuilder } from "@axe-core/playwright";
import { expect } from "@playwright/test";
import type { Page } from "@playwright/test";

export const search = async (p: Page, name: string) => {
  await p.getByRole("combobox", { name: "Search people and teams" }).fill(name);
  await p.getByRole("option", { name: new RegExp(name) }).first().click();
};
export const panel = (p: Page) => p.getByRole("complementary", { name: "Details" });
export const more = async (p: Page, action: string) => {
  await panel(p).getByRole("button", { name: "More actions" }).click();
  await p.getByRole("menuitem", { name: action }).click();
};
/** Choose someone in a dialog's person field. */
export const pick = async (p: Page, label: string, name: string) => {
  await p.getByRole("dialog").getByRole("combobox", { name: label }).fill(name);
  await p.getByRole("option", { name: new RegExp(name) }).first().click();
};
export const card = (p: Page, name: string) => p.locator("[data-card]").filter({ hasText: name });
export const notice = (p: Page) => p.locator(".MuiSnackbar-root");
export const menu = (p: Page, name: string) => p.getByRole("navigation", { name: "Main" }).getByRole("link", { name });

/** Automated accessibility rules. They catch about half of real problems, so they add to trying it by hand. */
export async function accessible(p: Page) {
  // Colours are read while things fade in, which would report contrast that nobody sees.
  await p.waitForTimeout(150);
  await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" || a.effect?.getTiming().iterations === Infinity));
  const { violations } = await new AxeBuilder({ page: p }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} (${n.any[0]?.message ?? n.none[0]?.message ?? ""})`).join(" | ")}`)).toEqual([]);
}

export function watch(p: Page) {
  const problems: string[] = [];
  p.on("pageerror", (e) => problems.push(e.message));
  p.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Failed to load resource/.test(m.text())) problems.push(m.text()); });
  return problems;
}
