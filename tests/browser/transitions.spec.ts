import { test, expect, type Page } from "@playwright/test";

const idle = async (page: Page) => {
  await expect(page.locator("html")).not.toHaveClass(/theme-switching/);
  await expect(page.locator("html")).not.toHaveAttribute("data-lang-switch", /.*/);
};
const errors = (page: Page) => {
  const list: string[] = [];
  page.on("pageerror", (e) => list.push(e.message));
  page.on("console", (m) => m.type() === "error" && list.push(m.text()));
  return list;
};

test("theme toggle runs a radial view transition and persists", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.evaluate(() => {
    (window as any).__vt = 0;
    const orig = document.startViewTransition.bind(document);
    document.startViewTransition = ((cb: any) => { (window as any).__vt++; return orig(cb); }) as any;
  });
  const before = await page.locator("html").getAttribute("data-theme");
  await page.locator(".theme").click();
  await expect(page.locator("html")).toHaveClass(/theme-switching/);
  await expect(page.locator("html")).toHaveAttribute("data-theme-direction", /on|off/);
  await idle(page);
  expect(await page.evaluate(() => (window as any).__vt)).toBe(1);
  const after = await page.locator("html").getAttribute("data-theme");
  expect(after).not.toBe(before);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", after!);
  expect(errs).toEqual([]);
});

test("theme toggle is instant under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const before = await page.locator("html").getAttribute("data-theme");
  await page.locator(".theme").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", before!);
  await expect(page.locator("html")).not.toHaveClass(/theme-switching/);
});

test("rapid theme toggling ends consistent with no leftovers", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  const start = await page.locator("html").getAttribute("data-theme");
  for (let i = 0; i < 5; i++) await page.locator(".theme").click({ force: true, noWaitAfter: true }).catch(() => {});
  await idle(page);
  const now = await page.locator("html").getAttribute("data-theme");
  const stored = await page.evaluate(() => localStorage.getItem("theme"));
  expect(stored ?? "dark").toBe(now);
  expect(["dark", "light"]).toContain(now);
  expect(start === "dark" || start === "light").toBeTruthy();
  expect(errs).toEqual([]);
});

test("page navigation animates only the incoming content, from 70% opacity, rising 6px", async ({ page }) => {
  await page.goto("/projects/");
  await page.evaluate(() => {
    const w = window as any; w.__s = [];
    const pe = (n: string) => getComputedStyle(document.documentElement, `::view-transition-${n}(page-content)`);
    const tick = () => {
      if (document.documentElement.hasAttribute("data-astro-transition")) {
        const o = pe("old"), n = pe("new");
        const hidden = [...document.querySelectorAll(".reveal:not(.is-revealed)")].filter((e) => { const b = e.getBoundingClientRect(); return b.top < innerHeight && b.bottom > 0; }).length;
        w.__s.push({ oldShown: o.display !== "none", nu: +n.opacity, ty: new DOMMatrixReadOnly(n.transform === "none" ? undefined : n.transform).m42, hidden });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  await page.locator('a[href^="/projects/"]:not([href="/projects/"])').first().click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/$/);
  await page.waitForTimeout(700);
  const s: { oldShown: boolean; nu: number; ty: number; hidden: number }[] = await page.evaluate(() => (window as any).__s);
  expect(s.length).toBeGreaterThan(8);
  expect(s.some((x) => x.oldShown)).toBe(false); // the outgoing snapshot is never shown: no overlap, no ghosting
  expect(Math.min(...s.map((x) => x.nu))).toBeGreaterThanOrEqual(0.69); // never starts from invisible: no blank frame
  expect(Math.max(...s.map((x) => x.ty))).toBeCloseTo(6, 0);
  expect(s.at(-1)!.nu).toBeGreaterThan(0.98);
  expect(Math.max(...s.map((x) => x.hidden))).toBe(0); // scroll reveals do not hide what is already on screen
});

// Regression: <html transition:animate="none"> turned the whole document into one named snapshot that painted
// blank for the length of the animation on Home <-> About / case study / article.
test("cross-route navigation never paints a blank frame and never reloads the document", async ({ page, browser }) => {
  const routes = ["/", "/about/", "/projects/", "/projects/econolyze/", "/blog/", "/blog/growth-through-java-communities/"];
  const context = page.context();
  for (const from of ["/", "/about/", "/projects/econolyze/"]) {
    for (const to of routes.filter((r) => r !== from)) {
      await page.goto(from);
      await page.waitForTimeout(700);
      await page.evaluate(() => ((window as any).__doc = "same"));
      const cdp = await context.newCDPSession(page);
      const sizes: number[] = [];
      cdp.on("Page.screencastFrame", async (f: any) => { sizes.push(f.data.length); await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {}); });
      await cdp.send("Page.startScreencast", { format: "jpeg", quality: 40, everyNthFrame: 1 });
      await page.waitForTimeout(200);
      await page.evaluate((href) => { const a = document.createElement("a"); a.href = href; a.style.display = "none"; document.body.append(a); a.click(); }, to);
      await expect(page).toHaveURL(new RegExp(to.replace(/\//g, "\\/") + "$"));
      await page.waitForTimeout(600);
      await cdp.send("Page.stopScreencast");
      await cdp.detach();
      expect(await page.evaluate(() => (window as any).__doc), `${from} -> ${to} reloaded the document`).toBe("same");
      const max = Math.max(...sizes);
      expect(sizes.filter((x) => x < max * 0.3).length, `${from} -> ${to} painted blank frames`).toBe(0);
    }
  }
});

test("page navigation: header persists, content transitions, history works", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.evaluate(() => ((window as any).__same = true));
  const header = await page.locator(".header").evaluate((el) => getComputedStyle(el).viewTransitionName);
  expect(header).toBe("site-header");
  await page.locator('.primary-nav a[href="/about/"]').first().click();
  await expect(page).toHaveURL(/\/about\/$/);
  expect(await page.evaluate(() => (window as any).__same)).toBe(true); // same document: client routed
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await page.goForward();
  await expect(page).toHaveURL(/\/about\/$/);
  expect(errs).toEqual([]);
});

test("language switch tags text, keeps scroll and cleans up", async ({ page }) => {
  const errs = errors(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.evaluate(() => scrollTo({ top: 160, behavior: "instant" }));
  const y = await page.evaluate(() => scrollY);
  // Mouse click: locator.click() would scroll the sticky control into view first.
  const box = (await page.locator(".language-toggle").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("html")).toHaveAttribute("data-lang-switch", "");
  await expect(page).toHaveURL(/\/pt\/$/);
  await idle(page);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(y, 0);
  expect(await page.locator("[style*='view-transition-name']").count()).toBe(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/pt\/$/);
  expect(errs).toEqual([]);
});

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`language switch keeps the hero, buttons and links row in place at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const [from, to] of [["/", /\/pt\/$/], ["/pt/", /\/$/]] as const) {
      await page.goto(from);
      await page.waitForTimeout(500);
      await page.evaluate(() => {
        const w = window as any; const seen = new Set<string>(); w.__seen = seen; w.__cls = 0;
        new PerformanceObserver((l) => l.getEntries().forEach((e: any) => { if (!e.hadRecentInput) w.__cls += e.value; })).observe({ type: "layout-shift", buffered: false });
        const read = () => [".hero", ".actions", ".button.primary", ".hero-links", ".hero-resume", ".specialty-strip", ".stack-list"].map((q) => {
          const r = document.querySelector(q)!.getBoundingClientRect();
          return `${q}:${Math.round(r.x)},${Math.round(r.y)},${q === ".hero-resume" ? "" : Math.round(r.width)},${Math.round(r.height)}`;
        }).join("|");
        const tick = () => { seen.add(read()); requestAnimationFrame(tick); };
        tick();
      });
      const box = (await page.locator(".language-toggle").boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page).toHaveURL(to);
      await idle(page);
      const r = await page.evaluate(() => ({ states: [...(window as any).__seen], cls: (window as any).__cls }));
      expect(r.states).toHaveLength(1); // every structural box identical before, during and after
      expect(r.cls).toBeLessThan(0.01);
    }
  });
}

// English is the reference layout: the role, the buttons, the links and the technology strip must sit at
// exactly the same coordinates in Portuguese. 1100px used to push them 29px down (a 4-line Portuguese intro).
for (const [width, hyphens] of [[390, "auto"], [820, "auto"], [1066, "auto"], [1100, "auto"], [1156, "auto"], [1440, "auto"], [1914, "manual"], [1100, "manual"], [390, "manual"]] as const) {
  test(`hero buttons and links sit at identical coordinates in English and Portuguese at ${width}px (hyphens: ${hyphens})`, async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width, height: 800 } });
    const page = await context.newPage();
    const read = () => page.evaluate(() => Object.fromEntries([".role", ".button.primary", ".hero-links li:nth-child(1) a", ".hero-links li:nth-child(2) a", ".hero-resume", ".specialty-strip"].map((q) => {
      const r = document.querySelector(q)!.getBoundingClientRect();
      return [q, q === ".hero-resume" ? [r.x, r.y] : [r.x, r.y, r.width, r.height]];
    })));
    // Browsers differ in Portuguese hyphenation support; "manual" reproduces one without it.
    const css = `*{hyphens:${hyphens}!important}`;
    await page.goto("/");
    await page.addStyleTag({ content: css });
    const en = await read();
    await page.goto("/pt/");
    await page.addStyleTag({ content: css });
    expect(await read()).toEqual(en);
    await context.close();
  });
}

test("language switch leaves identical text and logos untouched", async ({ page }) => {
  await page.goto("/");
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const w = window as any; w.__anim = { changed: new Set<string>(), name: "" };
    const tick = () => {
      if (document.documentElement.hasAttribute("data-lang-switch")) {
        w.__anim.name ||= getComputedStyle(document.querySelector(".hero-name")!).viewTransitionName;
        document.documentElement.getAnimations({ subtree: true }).forEach((a) => {
          const pe = (a.effect as any)?.pseudoElement as string | undefined;
          if (pe?.includes("view-transition")) w.__anim.changed.add(pe);
        });
      }
      requestAnimationFrame(tick);
    };
    tick();
  });
  const box = (await page.locator(".language-toggle").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page).toHaveURL(/\/pt\/$/);
  await idle(page);
  const { changed, name } = await page.evaluate(() => ({ changed: [...(window as any).__anim.changed] as string[], name: (window as any).__anim.name as string }));
  expect(name).toMatch(/^lang-\d+$/);
  // Something did animate (the changed text), but nothing is animating the unchanged name (apart from the no-op group).
  expect(changed.some((pe) => /lang-\d+/.test(pe) && !pe.includes(`(${name})`))).toBe(true);
  expect(changed.filter((pe) => pe.includes(`(${name})`) && !pe.includes("view-transition-group"))).toEqual([]);
  await expect(page.locator(".hero-name")).toBeVisible();
});

for (const [from, to] of [["/", /\/pt\/$/], ["/pt/", /\/$/]] as const) {
  test(`language switch erases then rewrites text (${from})`, async ({ page }) => {
    await page.goto(from);
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      const w = window as any; w.__seen = { old: new Set<string>(), neu: new Set<string>(), t0: 0, t1: 0 };
      const tick = () => {
        if (document.documentElement.hasAttribute("data-lang-switch")) {
          w.__seen.t0 ||= performance.now(); w.__seen.t1 = performance.now();
          document.documentElement.getAnimations({ subtree: true }).forEach((a) => {
            const pe = (a.effect as any)?.pseudoElement as string | undefined;
            const name = (a as any).animationName as string | undefined;
            if (pe?.includes("-old(lang-") && name) w.__seen.old.add(name);
            if (pe?.includes("-new(lang-") && name) w.__seen.neu.add(name);
          });
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
    const box = (await page.locator(".language-toggle").boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page).toHaveURL(to);
    await idle(page);
    const seen = await page.evaluate(() => { const s = (window as any).__seen; return { old: [...s.old], neu: [...s.neu], ms: s.t1 - s.t0 }; });
    expect(seen.old.some((n: string) => n.startsWith("lang-erase"))).toBe(true);
    expect(seen.neu.some((n: string) => n.startsWith("lang-write"))).toBe(true);
    expect(await page.locator("[style*='view-transition-name']").count()).toBe(0);
  });
}

test("rapid language switching never overlaps or leaves the page tagged", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.waitForTimeout(500);
  for (let i = 0; i < 4; i++) {
    // Between two switches the toggle can be absent for an instant; that click is simply skipped.
    const box = await page.locator(".language-toggle").boundingBox().catch(() => null);
    if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(90);
  }
  await idle(page);
  expect(await page.locator("[style*='view-transition-name']").count()).toBe(0);
  expect(errs).toEqual([]);
});

test("language switch is skipped under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator(".language-toggle").click();
  await expect(page).toHaveURL(/\/pt\/$/);
  await expect(page.locator("html")).not.toHaveAttribute("data-lang-switch", /.*/);
});

test("theme, language and page transitions coexist; animations survive", async ({ page }) => {
  const errs = errors(page);
  await page.goto("/");
  await page.locator(".theme").click();
  await idle(page);
  await page.locator(".language-toggle").click();
  await expect(page).toHaveURL(/\/pt\/$/);
  await idle(page);
  await page.locator('.primary-nav a[href="/pt/about/"]').first().click();
  await expect(page).toHaveURL(/\/pt\/about\/$/);
  await page.locator(".language-toggle").click();
  await expect(page).toHaveURL(/\/about\/$/);
  await idle(page);
  await page.locator(".language-toggle").click();
  await page.locator(".language-toggle").click({ force: true }).catch(() => {});
  await idle(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", /dark|light/);
  expect(await page.locator("[style*='view-transition-name']").count()).toBe(0);
  expect(errs).toEqual([]);
});
