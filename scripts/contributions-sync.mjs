// @ts-check
// Collects the public pull requests the portfolio owner has opened in other people's repositories and
// stores them in data/contributions.json. Curated metadata lives in a different file, which this script
// never reads for writing, so a refresh can never overwrite it.
import { readFile, writeFile, rename } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { normalizePullRequest, selectLanguages, sortContributions, validateContributions } from "../src/lib/contributions.mjs";

export const username = "ErickMurakami";
const perPage = 100;
// The search API never returns more than 1,000 results, so ten full pages is the whole range.
const maxPages = 10;
const maxResults = 1000;

/** Raised when GitHub is limiting requests and waiting would take too long. The previous data stays
 * in place; the command line treats this as a warning rather than a failed run. */
export class RateLimitError extends Error {}

/** @param {number} ms */
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** How long to wait before retrying a limited request, in milliseconds, or null when it is too long.
 * @param {Response} response @param {number} now */
export function retryDelay(response, now = Date.now()) {
  const retryAfter = Number(response.headers.get("retry-after"));
  const reset = Number(response.headers.get("x-ratelimit-reset"));
  const remaining = response.headers.get("x-ratelimit-remaining");
  let delay = null;
  if (Number.isFinite(retryAfter) && retryAfter > 0) delay = retryAfter * 1000;
  else if (remaining === "0" && Number.isFinite(reset) && reset > 0) delay = Math.max(reset * 1000 - now, 0) + 1000;
  return delay !== null && delay <= 90_000 ? delay : null;
}

/** @param {string} url @param {typeof fetch} request @param {string | undefined} token
 * @param {(ms: number) => Promise<void>} sleep @param {boolean} [raw] */
async function getJson(url, request, token, sleep, raw = false) {
  for (let attempt = 1; ; attempt++) {
    const response = await request(url, {
      headers: {
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "erick-portfolio-contributions",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    });
    if (response.ok) return raw ? response.text() : response.json();
    // A 403 is a rate limit only when GitHub says so; any other 403 is a real error and must stay visible.
    const limited =
      response.status === 429 ||
      (response.status === 403 &&
        (response.headers.has("retry-after") || response.headers.get("x-ratelimit-remaining") === "0"));
    if (limited) {
      const delay = retryDelay(response);
      if (delay === null) throw new RateLimitError(`GitHub is rate limiting requests (HTTP ${response.status})`);
      if (attempt >= 4) throw new RateLimitError("GitHub kept rate limiting requests");
      await sleep(delay);
      continue;
    }
    if (response.status >= 500 && attempt < 3) {
      await sleep(2000 * attempt);
      continue;
    }
    throw new Error(`GitHub returned HTTP ${response.status}`);
  }
}

const buildFiles = /(^|\/)(pom\.xml|build\.gradle|build\.gradle\.kts)$/;
const maxBuildFiles = 5;
const maxBuildFileDepth = 4;

/** Frameworks recognised in build files, in the order they are listed. */
const frameworks = /** @type {[string, RegExp][]} */ ([
  ["Quarkus", /<packaging>\s*quarkus\s*<\/packaging>|io\.quarkus|quarkus-bom|quarkus-maven-plugin/i],
  ["Spring Boot", /org\.springframework\.boot|spring-boot-starter/i],
]);

/** Frameworks used by a repository, read from its Maven and Gradle files. Multi-module projects keep
 * them in submodules, so the shallowest few build files are read, not only the root one.
 * @param {string} repository @param {typeof fetch} request @param {string | undefined} token
 * @param {(ms: number) => Promise<void>} sleep */
async function detectFrameworks(repository, request, token, sleep) {
  const tree = await getJson(`https://api.github.com/repos/${repository}/git/trees/HEAD?recursive=1`, request, token, sleep);
  const paths = Array.isArray(tree?.tree)
    ? tree.tree
        .filter((/** @type {{ type?: string, path?: unknown }} */ node) => node.type === "blob" && typeof node.path === "string" && buildFiles.test(node.path))
        .map((/** @type {{ path: string }} */ node) => node.path)
        .filter((/** @type {string} */ path) => path.split("/").length <= maxBuildFileDepth)
        .sort((/** @type {string} */ a, /** @type {string} */ b) => a.split("/").length - b.split("/").length || a.localeCompare(b))
        .slice(0, maxBuildFiles)
    : [];
  const found = new Set();
  for (const path of paths) {
    const content = await getJson(`https://api.github.com/repos/${repository}/contents/${path.split("/").map(encodeURIComponent).join("/")}`, request, token, sleep, true);
    for (const [name, pattern] of frameworks) if (typeof content === "string" && pattern.test(content)) found.add(name);
  }
  return frameworks.map(([name]) => name).filter((name) => found.has(name));
}

/** What each repository is built with: frameworks from its build files, then its main programming
 * languages. One lookup per repository. A repository that can no longer be read keeps what was stored
 * before, so a transient failure never rewrites the data; a rate limit still aborts the whole run.
 * @param {import("../src/lib/contributions.mjs").Contribution[]} list @param {Map<string, string[]>} previous
 * @param {typeof fetch} request @param {string | undefined} token @param {(ms: number) => Promise<void>} sleep */
async function attachStack(list, previous, request, token, sleep) {
  /** @type {Map<string, string[]>} */
  const stacks = new Map();
  for (const { repository } of list) {
    if (stacks.has(repository)) continue;
    try {
      const languages = selectLanguages(await getJson(`https://api.github.com/repos/${repository}/languages`, request, token, sleep));
      if (!languages) throw new Error("Unusable languages response");
      stacks.set(repository, [...(await detectFrameworks(repository, request, token, sleep)), ...languages]);
    } catch (error) {
      if (error instanceof RateLimitError) throw error;
      stacks.set(repository, previous.get(repository) ?? []);
    }
  }
  return list.map((contribution) => ({ ...contribution, stack: stacks.get(contribution.repository) ?? [] }));
}

/** Every public pull request authored by `user` outside their own repositories, without duplicates.
 * The listing is only trusted when GitHub reports it as complete.
 * @param {string} user @param {{ request?: typeof fetch, token?: string, sleep?: (ms: number) => Promise<void>, previous?: Map<string, string[]> }} [options] */
export async function fetchContributions(user, { request = fetch, token = undefined, sleep = defaultSleep, previous = new Map() } = {}) {
  const query = `author:${user} type:pr is:public -user:${user}`;
  /** @type {Map<string, import("../src/lib/contributions.mjs").Contribution>} */
  const found = new Map();
  let seen = 0;
  for (let page = 1; page <= maxPages; page++) {
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(query)}&sort=created&order=desc&per_page=${perPage}&page=${page}`;
    const body = await getJson(url, request, token, sleep);
    if (!body || !Array.isArray(body.items) || !Number.isInteger(body.total_count) || body.items.length > perPage)
      throw new Error("Invalid GitHub response");
    if (body.incomplete_results === true) throw new Error("GitHub returned an incomplete result set");
    if (body.total_count > maxResults) throw new Error("More pull requests than the search API can list");
    for (const item of body.items) {
      const contribution = normalizePullRequest(item, user);
      if (contribution) found.set(contribution.id, contribution);
    }
    seen += body.items.length;
    if (body.items.length < perPage || seen >= body.total_count)
      return attachStack(sortContributions([...found.values()]), previous, request, token, sleep);
  }
  throw new Error("Pagination limit exceeded");
}

/** @param {unknown} data */
const serialise = (data) => JSON.stringify(data, null, 2) + "\n";

/** Updates the generated file. Returns true when its content changed.
 * @param {{ dataPath?: string, user?: string, request?: typeof fetch, token?: string, sleep?: (ms: number) => Promise<void> }} [options] */
export async function synchronizeContributions({
  dataPath = "data/contributions.json",
  user = username,
  request = fetch,
  token = process.env.GITHUB_TOKEN,
  sleep = defaultSleep,
} = {}) {
  /** @type {string | null} */
  let previous = null;
  /** @type {Map<string, string[]>} */
  const knownLanguages = new Map();
  try {
    previous = await readFile(dataPath, "utf8");
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== "ENOENT") throw error;
  }
  try {
    // What was stored only helps when a repository cannot be read again. A file from an older format
    // (or a damaged one) is simply regenerated, never a reason to stop.
    for (const c of validateContributions(JSON.parse(previous ?? ""), user).contributions) knownLanguages.set(c.repository, c.stack);
  } catch {}
  const contributions = await fetchContributions(user, { request, token, sleep, previous: knownLanguages });
  const next = serialise(validateContributions({ version: 1, username: user, contributions }, user));
  if (next === previous) return false;
  const temporary = `${dataPath}.tmp`;
  await writeFile(temporary, next, { mode: 0o644 });
  await rename(temporary, dataPath);
  return true;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  synchronizeContributions()
    .then((changed) => console.log(changed ? "Contributions updated." : "Contributions unchanged."))
    .catch((error) => {
      if (error instanceof RateLimitError) {
        // Previous data is kept. Annotate the run instead of failing it: the next scheduled run retries.
        console.log(`::warning title=GitHub rate limit::${error.message}. Contributions were not refreshed.`);
        return;
      }
      console.error(`Contribution sync failed (${error instanceof Error ? error.message : "unknown error"}). Previous data preserved.`);
      process.exitCode = 1;
    });
}
