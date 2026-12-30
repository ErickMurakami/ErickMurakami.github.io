import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";

const article = "/blog/shared-schema-vs-schema-per-tenant/";

test("a missing Portuguese address shows the Portuguese page and keeps the address", async ({ page }) => {
  // GitHub Pages answers every missing address with 404.html; the test server does not.
  await page.route(/nao-existe|does-not-exist/, (route) =>
    route.request().url().includes("/pt/404/")
      ? route.continue()
      : route.fulfill({ status: 404, contentType: "text/html", body: readFileSync("dist/404.html", "utf8") }),
  );
  await page.goto("/pt/blog/nao-existe/");
  await expect(page.locator("h1")).toHaveText("Página não encontrada.");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page).toHaveURL("/pt/blog/nao-existe/");
  await page.getByRole("link", { name: "Ver todos os artigos" }).click();
  await expect(page).toHaveURL("/pt/blog/");

  await page.goto("/blog/does-not-exist/");
  await expect(page.locator("h1")).toHaveText("Page not found.");
  await expect(page).toHaveURL("/blog/does-not-exist/");
  await page.getByRole("link", { name: "Browse all articles" }).click();
  await expect(page).toHaveURL("/blog/");
});

test("the 404 address parameter only accepts paths on this site", async ({ page }) => {
  await page.goto("/pt/404/?from=https://example.com/");
  await expect(page).toHaveURL("/pt/404/?from=https://example.com/");
});

for (const [route, message] of [
  [article, /^Selected, press (Ctrl\+C|⌘C)$/],
  [`/pt${article}`, /^Selecionado, tecle (Ctrl\+C|⌘C)$/],
] as const) {
  test(`blocked copying selects the code and says what to press: ${route}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("denied")) } });
    });
    await page.goto(route);
    const block = page.locator(".code-block").first();
    await block.locator(".code-copy").click();
    await expect(block.locator(".code-copy")).toHaveText(message);
    expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe((await block.locator("code").innerText()).trim());
  });
}

test("articles are described as articles, with their publication date", async ({ page }) => {
  const type = page.locator('meta[property="og:type"]');
  const published = page.locator('meta[property="article:published_time"]');
  for (const route of [article, `/pt${article}`]) {
    await page.goto(route);
    await expect(type).toHaveAttribute("content", "article");
    const date = await page.locator(".article-header time").getAttribute("datetime");
    await expect(published).toHaveAttribute("content", date!);
  }
  for (const [route, name] of [["/blog/", "Articles"], ["/pt/blog/", "Artigos"]]) {
    await page.goto(route);
    await expect(type).toHaveAttribute("content", "website");
    await expect(published).toHaveCount(0);
    await expect(page).toHaveTitle(`${name} · Erick Murakami`);
    await expect(page.locator("h1")).toHaveText(name);
  }
});

test("listing rows share one right edge and have no reserved gaps", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of ["/blog/", "/pt/blog/"]) {
    await page.goto(route);
    const rows = await page.locator(".post-index .post-item").evaluateAll((items) =>
      items.map((item) => {
        const range = document.createRange();
        range.selectNodeContents(item.querySelector(".post-aside > span") ?? item.querySelector(".post-aside")!);
        return {
          off: Math.abs(range.getBoundingClientRect().right - item.getBoundingClientRect().right),
          reserved: item.querySelectorAll("div .lang-sized, div.lang-sized").length,
        };
      }),
    );
    expect(rows.length).toBeGreaterThan(1);
    for (const row of rows) {
      expect(row.off).toBeLessThan(1);
      expect(row.reserved).toBe(0);
    }
  }
});
