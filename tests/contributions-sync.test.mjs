import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  fetchContributions,
  synchronizeContributions,
  RateLimitError,
  retryDelay,
} from "../scripts/contributions-sync.mjs";
import {
  buildContributions,
  localizedDescription,
  normalizePullRequest,
  selectLanguages,
  statusOf,
  summarise,
  validateContributions,
  validateCuration,
} from "../src/lib/contributions.mjs";

const user = "ErickMurakami";
const item = (number, patch = {}, repo = "acme/widgets") => ({
  number,
  title: `Pull request ${number}`,
  html_url: `https://github.com/${repo}/pull/${number}`,
  repository_url: `https://api.github.com/repos/${repo}`,
  state: "open",
  draft: false,
  body: "Explains the change in one clear sentence.",
  labels: [],
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-02T10:00:00Z",
  closed_at: null,
  pull_request: { merged_at: null },
  token: "must-not-be-stored",
  ...patch,
});
const page = (items, total = items.length, extra = {}) =>
  new Response(JSON.stringify({ total_count: total, incomplete_results: false, items, ...extra }));

test("state is derived from merge information, never from closed alone", () => {
  const merged = normalizePullRequest(
    item(1, { state: "closed", closed_at: "2026-11-03T10:00:00Z", pull_request: { merged_at: "2026-11-03T10:00:00Z" } }),
    user,
  );
  const closed = normalizePullRequest(item(2, { state: "closed", closed_at: "2026-11-03T10:00:00Z" }), user);
  const open = normalizePullRequest(item(3), user);
  const draft = normalizePullRequest(item(4, { draft: true }), user);
  assert.deepEqual([merged, closed, open, draft].map(statusOf), ["merged", "closed", "open", "draft"]);
  assert.equal(merged.mergedAt, "2026-11-03T10:00:00Z");
  assert.equal(closed.mergedAt, null);
});

test("only documented fields are stored and own repositories are skipped", () => {
  const stored = normalizePullRequest(item(5, { labels: [{ name: "b" }, { name: "a" }, { name: "a" }] }), user);
  assert.ok(!JSON.stringify(stored).includes("must-not-be-stored"));
  assert.deepEqual(stored.labels, ["a", "b"]);
  assert.equal(stored.id, "acme/widgets#5");
  assert.equal(normalizePullRequest(item(6, {}, `${user}/own`), user), null);
  assert.equal(normalizePullRequest({ ...item(7), pull_request: undefined }, user), null);
  for (const patch of [{ html_url: "https://evil.example/x" }, { state: "weird" }, { created_at: "yesterday" }])
    assert.throws(() => normalizePullRequest(item(8, patch), user));
});

test("descriptions are short plain-text excerpts", () => {
  assert.equal(summarise("## Summary\n\n- [ ] done\n\nFixes the **cache** [bug](https://x.test) in the loader.\n\nMore."), "Fixes the cache bug in the loader.");
  assert.equal(summarise("<!-- template -->\n\n---\n"), null);
  assert.equal(summarise(null), null);
  assert.ok(summarise("word ".repeat(100), 50).endsWith("…"));
});

test("paginates, removes duplicates and sorts deterministically", async () => {
  const urls = [];
  const first = Array.from({ length: 100 }, (_, i) => item(i + 1, { created_at: `2026-10-${String((i % 28) + 1).padStart(2, "0")}T10:00:00Z` }));
  const second = [item(100), item(101), item(102, {}, "other/repo")];
  const request = async (url) => {
    if (String(url).includes("/languages")) return new Response(JSON.stringify({ Java: 100 }));
    if (String(url).includes("/git/trees/")) return new Response(JSON.stringify({ tree: [] }));
    urls.push(String(url));
    assert.ok(String(url).startsWith("https://api.github.com/search/issues?"));
    assert.ok(decodeURIComponent(String(url)).includes(`author:${user} type:pr is:public -user:${user}`));
    return urls.length === 1 ? page(first, 103) : page(second, 103);
  };
  const result = await fetchContributions(user, { request });
  assert.equal(urls.length, 2);
  assert.ok(urls[1].includes("page=2"));
  assert.equal(result.length, 102, "item 100 appears on both pages and is kept once");
  assert.deepEqual(result.map((c) => c.id), [...result].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)).map((c) => c.id));
  const subset = first.slice(0, 50);
  assert.deepEqual(
    await fetchContributions(user, { request: async () => page(subset.concat(second), 53) }),
    await fetchContributions(user, { request: async () => page([...second].reverse().concat([...subset].reverse()), 53) }),
    "the order GitHub returns items in does not change the stored order",
  );
});

test("the main languages of each repository come from GitHub, one request per repository", async () => {
  assert.deepEqual(selectLanguages({ HTML: 647, Java: 263, CSS: 55, JavaScript: 32 }), ["Java"], "markup and style sheets are not programming languages");
  assert.deepEqual(selectLanguages({ HTML: 950, Python: 50 }), ["Python"], "the largest programming language is always kept");
  assert.deepEqual(selectLanguages({ HTML: 90, CSS: 10 }), [], "a repository without programming languages has no stack");
  assert.deepEqual(selectLanguages({ Rust: 943, Python: 50 }), ["Rust"], "small shares are not part of the stack");
  assert.deepEqual(selectLanguages({ A: 4, B: 3, C: 2, D: 1 }), ["A", "B", "C"]);
  assert.equal(selectLanguages({ Java: "many" }), null);
  assert.equal(selectLanguages([]), null);
  const languageCalls = [];
  const request = async (url) => {
    const href = String(url);
    if (href.includes("/git/trees/")) return new Response(JSON.stringify({ tree: [] }));
    if (href.includes("/languages")) {
      languageCalls.push(href);
      return new Response(JSON.stringify(href.includes("acme/widgets") ? { Java: 900, Kotlin: 100 } : { Go: 1 }));
    }
    return page([item(1), item(2), item(3, {}, "other/repo")]);
  };
  const result = await fetchContributions(user, { request });
  assert.equal(languageCalls.length, 2, "two repositories, three pull requests");
  assert.deepEqual(result.find((c) => c.id === "acme/widgets#1").stack, ["Java", "Kotlin"]);
  assert.deepEqual(result.find((c) => c.id === "other/repo#3").stack, ["Go"]);
  // A repository that cannot be read keeps its stored languages; it never blanks the data.
  const failing = async (url) => (String(url).includes("/languages") ? new Response("", { status: 404 }) : page([item(1)]));
  const kept = await fetchContributions(user, { request: failing, previous: new Map([["acme/widgets", ["Java"]]]) });
  assert.deepEqual(kept[0].stack, ["Java"]);
  assert.deepEqual((await fetchContributions(user, { request: failing }))[0].stack, []);
  // ...but a rate limit while reading them still aborts the run so that nothing is replaced.
  await assert.rejects(
    fetchContributions(user, {
      sleep: async () => {},
      request: async (url) => (String(url).includes("/languages") ? new Response("", { status: 429 }) : page([item(1)])),
    }),
    RateLimitError,
  );
});

test("frameworks are read from the build files of every module, not only the root", async () => {
  const fetched = [];
  const request = async (url) => {
    const href = String(url);
    if (href.includes("/languages")) return new Response(JSON.stringify({ HTML: 700, Java: 300 }));
    if (href.includes("/git/trees/"))
      return new Response(
        JSON.stringify({
          tree: [
            { type: "blob", path: "index.html" },
            { type: "blob", path: "effective-java/pom.xml" },
            { type: "blob", path: "effective-java/chapter-03/item-10/pom.xml" },
            { type: "blob", path: "effective-java/chapter-03/item-10/src/main/deep/er/than/allowed/pom.xml" },
          ],
        }),
      );
    if (href.includes("/contents/")) {
      fetched.push(decodeURIComponent(href.split("/contents/")[1]));
      return new Response(href.includes("item-10") ? "<project><packaging>quarkus</packaging></project>" : "<project><modules/></project>");
    }
    return page([item(1)]);
  };
  const [result] = await fetchContributions(user, { request });
  assert.deepEqual(result.stack, ["Quarkus", "Java"], "frameworks first, markup never");
  assert.deepEqual(fetched, ["effective-java/pom.xml", "effective-java/chapter-03/item-10/pom.xml"]);
});

test("an empty result is a valid result", async () => {
  assert.deepEqual(await fetchContributions(user, { request: async () => page([]) }), []);
});

test("incomplete, oversized or malformed responses are rejected", async () => {
  for (const response of [
    () => page([item(1)], 1, { incomplete_results: true }),
    () => page([item(1)], 1001),
    () => new Response("{}"),
    () => new Response("", { status: 401 }),
    () => new Response("", { status: 403 }),
  ])
    await assert.rejects(fetchContributions(user, { request: async () => response() }));
});

test("rate limits are waited out once and then reported without replacing data", async () => {
  const waits = [];
  const sleep = async (ms) => void waits.push(ms);
  let calls = 0;
  const limited = () => new Response("", { status: 429, headers: { "retry-after": "2" } });
  const recovered = await fetchContributions(user, {
    sleep,
    request: async () => (++calls === 1 ? limited() : page([item(1)])),
  });
  assert.equal(recovered.length, 1);
  assert.deepEqual(waits, [2000]);
  await assert.rejects(
    fetchContributions(user, { sleep, request: async () => limited() }),
    RateLimitError,
  );
  const farAway = new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3600) } });
  assert.equal(retryDelay(farAway), null);
  await assert.rejects(
    fetchContributions(user, { sleep, request: async () => new Response("", { status: 403, headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 3600) } }) }),
    RateLimitError,
  );
});

test("synchronisation is idempotent, atomic and leaves curated metadata untouched", async () => {
  const dir = await mkdtemp(join(tmpdir(), "contributions-"));
  const dataPath = join(dir, "contributions.json");
  const curatedPath = join(dir, "curated.json");
  const curated = JSON.stringify({ version: 1, contributions: { "acme/widgets#1": { featured: true, category: "backend", description: { en: "Mine", pt: "Minha" }, technologies: ["Java"] } } }, null, 2);
  await writeFile(curatedPath, curated);
  const first = async () => page([item(1)]);
  assert.equal(await synchronizeContributions({ dataPath, user, request: first, token: undefined }), true);
  const written = await readFile(dataPath, "utf8");
  validateContributions(JSON.parse(written), user);
  assert.ok(written.endsWith("\n"));
  assert.equal(await synchronizeContributions({ dataPath, user, request: first, token: undefined }), false, "same data: no change");
  assert.equal(await readFile(dataPath, "utf8"), written);
  // GitHub changes (title and state): the generated file follows, curated metadata is byte-for-byte intact.
  const changed = async () => page([item(1, { title: "Renamed", state: "closed", closed_at: "2026-11-05T10:00:00Z", pull_request: { merged_at: "2026-11-05T10:00:00Z" } })]);
  assert.equal(await synchronizeContributions({ dataPath, user, request: changed, token: undefined }), true);
  assert.equal(JSON.parse(await readFile(dataPath, "utf8")).contributions[0].merged, true);
  assert.equal(await readFile(curatedPath, "utf8"), curated);
  const view = buildContributions(JSON.parse(await readFile(dataPath, "utf8")), JSON.parse(curated), "pt");
  assert.equal(view.featured[0].title, "Renamed");
  assert.equal(view.featured[0].curated.text, "Minha");
  assert.deepEqual(view.featured[0].technologies, ["Java"], "curated technologies win");
  const automatic = buildContributions({ contributions: [{ ...JSON.parse(await readFile(dataPath, "utf8")).contributions[0], stack: ["Rust"] }] }, { contributions: {} }, "en");
  assert.deepEqual(automatic.others[0].technologies, ["Rust"], "otherwise the repository languages");
  // A failed run leaves the previous file exactly as it was.
  const before = await readFile(dataPath, "utf8");
  await assert.rejects(synchronizeContributions({ dataPath, user, request: async () => { throw new Error("offline"); }, token: undefined }));
  await assert.rejects(synchronizeContributions({ dataPath, user, request: async () => new Response("", { status: 500 }), sleep: async () => {}, token: undefined }));
  assert.equal(await readFile(dataPath, "utf8"), before);
  // A file from an older format is regenerated instead of blocking the run.
  await writeFile(dataPath, JSON.stringify({ version: 1, username: user, contributions: [{ id: "acme/widgets#1" }] }));
  assert.equal(await synchronizeContributions({ dataPath, user, request: changed, token: undefined }), true);
  validateContributions(JSON.parse(await readFile(dataPath, "utf8")), user);
});

test("curated metadata is validated", () => {
  assert.doesNotThrow(() => validateCuration({ version: 1, contributions: {} }));
  assert.doesNotThrow(() => validateCuration({ version: 1, contributions: { "a/b#1": { featured: true, hidden: false, category: "bug-fix", description: "x", technologies: ["Java"] } } }));
  for (const bad of [
    { "a/b": {} },
    { "a/b#1": { category: "nonsense" } },
    { "a/b#1": { featured: "yes" } },
    { "a/b#1": { description: { fr: "non" } } },
    { "a/b#1": { technologies: "Java" } },
    { "a/b#1": { surprise: true } },
  ])
    assert.throws(() => validateCuration({ version: 1, contributions: bad }));
  assert.throws(() => validateCuration({ version: 2, contributions: {} }));
});

test("hidden entries are dropped, featured ones separated, descriptions localised", () => {
  const data = {
    contributions: [
      normalizePullRequest(item(1), user),
      normalizePullRequest(item(2, { created_at: "2026-11-05T10:00:00Z" }), user),
      normalizePullRequest(item(3, { created_at: "2026-11-06T10:00:00Z" }), user),
    ],
  };
  const curation = { contributions: { "acme/widgets#1": { hidden: true }, "acme/widgets#2": { featured: true, description: { en: "English only" } }, "gone/away#9": { featured: true } } };
  const view = buildContributions(data, curation, "pt");
  assert.deepEqual(view.featured.map((e) => e.id), ["acme/widgets#2"]);
  assert.deepEqual(view.others.map((e) => e.id), ["acme/widgets#3"]);
  assert.deepEqual(view.featured[0].curated, { text: "English only", lang: "en" });
  assert.deepEqual(localizedDescription("plain", "pt"), { text: "plain" });
  assert.equal(localizedDescription(undefined, "en"), null);
  assert.deepEqual(buildContributions({ contributions: [] }, { contributions: {} }, "en"), { featured: [], others: [] });
});
