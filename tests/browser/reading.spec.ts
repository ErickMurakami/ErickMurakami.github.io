import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const article = "/blog/shared-schema-vs-schema-per-tenant/";

test("project index quotes each case study's own problem statement", async ({ page }) => {
  for (const [route, folder] of [["/", "projects"], ["/pt/", "projects-pt"]]) {
    await page.goto(route);
    const statement = page.locator('[data-project="Econolyze"] .project-problem > span:last-child');
    const text = (await statement.textContent())!.trim();
    const source = readFileSync(`src/content/${folder}/econolyze.md`, "utf8").replace(/\s+/g, " ");
    expect(text.length).toBeGreaterThan(20);
    expect(source).toContain(text);
    await expect(page.locator(".project-problem")).toHaveCount(6);
  }
});

for (const width of [390, 1440]) {
  test(`contents rail follows the reading position and stays usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(article);
    const headings = await page.locator(".prose h2").evaluateAll(nodes => nodes.map(node => node.id));
    if (width >= 1440) {
      const rail = page.locator("[data-toc]");
      await expect(rail).toBeVisible();
      await expect(rail.locator("a")).toHaveCount(headings.length);
      await expect(rail.locator('a[aria-current="true"]')).toHaveAttribute("href", `#${headings[0]}`);
      await page.locator(`#${headings[3]}`).evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
      await expect(rail.locator('a[aria-current="true"]')).toHaveAttribute("href", `#${headings[3]}`);
      await rail.locator(`a[href="#${headings[5]}"]`).click();
      await expect(page.locator(`#${headings[5]}`)).toBeInViewport();
    } else {
      await expect(page.locator("[data-toc]")).toBeHidden();
      const disclosure = page.locator(".toc-mobile");
      await expect(disclosure.locator("ol")).toBeHidden();
      await disclosure.locator("summary").click();
      await expect(disclosure.locator("a")).toHaveCount(headings.length);
      await disclosure.locator(`a[href="#${headings[2]}"]`).click();
      await expect(page.locator(`#${headings[2]}`)).toBeInViewport();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("code blocks keep their source text and offer a keyboard-accessible copy action", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(article);
  const block = page.locator(".code-block").filter({ has: page.locator('pre[data-language="sql"]') }).first();
  await expect(block.locator(".code-copy")).toHaveText("Copy");
  const source = await block.locator("code").innerText();
  await block.locator(".code-copy").focus();
  await page.keyboard.press("Enter");
  await expect(block.locator(".code-copy")).toHaveText("Copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(source);
  await expect(block.locator(".code-copy")).toHaveText("Copy", { timeout: 4000 });
});

test("article code and copy buttons degrade to plain code without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(article);
  await expect(page.locator(".code-copy")).toHaveCount(0);
  expect(await page.locator(".prose pre").count()).toBeGreaterThan(3);
  await expect(page.locator("[data-toc] a").first()).toHaveAttribute("href", /^#/);
  await context.close();
});

test("footer keeps professional links reachable on every route", async ({ page }) => {
  for (const route of ["/", "/pt/", "/projects/econolyze/", article]) {
    await page.goto(route);
    const footer = page.locator("footer.footer");
    await expect(footer.locator('a[href="https://github.com/ErickMurakami"]')).toHaveCount(1);
    await expect(footer.locator('a[href="https://www.linkedin.com/in/erick-murakami"]')).toHaveCount(1);
    await expect(footer.locator('a[href$=".pdf"]')).toHaveCount(1);
    await expect(footer.locator(".footer-icons a[aria-label] > .lava-icon")).toHaveCount(4);
    await expect(footer.locator(".brand-symbol")).toHaveText("EM.");
  }
});
