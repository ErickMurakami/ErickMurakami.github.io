import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

type Entry = { id: string; repository: string; url: string; title: string; state: string; draft: boolean; merged: boolean; mergedAt: string | null; stack: string[] };
const data = JSON.parse(await readFile("data/contributions.json", "utf8"));
const curated = JSON.parse(await readFile("data/contributions-curated.json", "utf8"));
const visible: Entry[] = data.contributions.filter((entry: Entry) => !curated.contributions[entry.id]?.hidden);
const repositories = [...new Set(visible.map((entry) => entry.repository))];
const words = {
  en: { heading: "Open source contributions", status: { merged: "Merged", open: "In review", draft: "Draft", closed: "Closed" } },
  pt: { heading: "Contribuições open source", status: { merged: "Mesclado", open: "Em revisão", draft: "Rascunho", closed: "Fechado" } },
};
const statusOf = (entry: Entry) => (entry.mergedAt ? "merged" : entry.state === "closed" ? "closed" : entry.draft ? "draft" : "open");
const openAll = (page: Page) =>
  page.locator("#open-source details.experience-more").evaluateAll((all) => all.forEach((d) => ((d as HTMLDetailsElement).open = true)));

const routes = [
  { name: "Projects page", en: "/projects/", pt: "/pt/projects/" },
  { name: "home", en: "/", pt: "/pt/" },
] as const;

for (const route of routes)
  for (const locale of ["en", "pt"] as const) {
    test(`open source contributions on the ${route.name} in ${locale}: one dropdown per repository`, async ({ page }) => {
      await page.goto(route[locale]);
      const section = page.locator("#open-source");
      await expect(section.getByRole("heading", { level: 2, name: words[locale].heading })).toBeVisible();
      await expect(page.locator("h1")).toHaveCount(1);
      if (!visible.length) {
        if (route.name === "home") await expect(section).toHaveCount(0);
        else await expect(section.locator(".open-source-empty")).toBeVisible();
        return;
      }
      const groups = section.locator(".contribution-groups > li");
      await expect(groups).toHaveCount(repositories.length);
      for (const [index, repository] of repositories.entries()) {
        const group = groups.nth(index);
        await expect(group.getByRole("heading", { level: 3 })).toHaveText(repository);
        const summary = group.locator("summary");
        await expect(summary).toHaveAttribute("aria-label", new RegExp(repository));
        // Collapsed until asked for, like a position under Professional experience.
        await expect(group.locator(".contribution").first()).toBeHidden();
        await summary.click();
        await expect(group.locator(".contribution").first()).toBeVisible();
      }
      // The arrow sits at the far right of the entry.
      const arrow = await groups.first().locator("summary").boundingBox();
      const entry = await groups.first().boundingBox();
      expect(Math.abs(entry!.x + entry!.width - (arrow!.x + arrow!.width))).toBeLessThan(2);
      // The stack of each repository is listed without opening it.
      for (const [index, repository] of repositories.entries()) {
        const stack = visible.find((e) => e.repository === repository)!.stack;
        for (const name of stack) await expect(groups.nth(index).locator(".tags").first()).toContainText(name);
      }
    });
  }

for (const locale of ["en", "pt"] as const) {
  test(`every pull request links to GitHub with its own status in ${locale}`, async ({ page }) => {
    test.skip(!visible.length, "no contributions collected");
    await page.goto(locale === "pt" ? "/pt/projects/" : "/projects/");
    await openAll(page);
    const rows = page.locator("#open-source .contribution");
    await expect(rows).toHaveCount(visible.length);
    for (const entry of visible) {
      const row = page.locator(`.contribution:has(a[href="${entry.url}"])`);
      const link = row.getByRole("heading").getByRole("link");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
      await expect(link).toContainText(entry.title);
      // A closed pull request is only called merged when GitHub says it was merged.
      const status = statusOf(entry);
      await expect(row).toHaveAttribute("data-status", status);
      await expect(row.locator(".status-label")).toHaveText(words[locale].status[status]);
    }
    await expect(page.locator('#open-source a[href^="https://github.com/search?q="]').first()).toHaveAttribute("href", /type=pullrequests$/);
  });
}

test("the section does not move when the language changes", async ({ page }) => {
  test.skip(!visible.length, "no contributions collected");
  for (const route of routes) {
    const measure = async (path: string) => {
      await page.goto(path);
      await openAll(page);
      return page.evaluate(() => {
        const box = (selector: string) => {
          const element = document.querySelector(selector);
          if (!element) return null;
          const rect = element.getBoundingClientRect();
          return [Math.round(rect.x), Math.round(rect.y + scrollY)];
        };
        return ["#open-source h2", ".contribution-groups > li", ".repo-group-name", ".contribution-groups summary", ".contribution", ".contribution .status-label", ".contribution .status-date"].map(box);
      });
    };
    expect(await measure(route.pt), route.name).toEqual(await measure(route.en));
  }
});

for (const path of ["/", "/pt/", "/projects/", "/pt/projects/"]) {
  test(`open source section has no accessibility violations at ${path}`, async ({ page }) => {
    // Without the entrance animation, so colours are measured at their final value.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    await openAll(page);
    const results = await new AxeBuilder({ page }).include("#open-source").analyze();
    expect(results.violations).toEqual([]);
  });
}
