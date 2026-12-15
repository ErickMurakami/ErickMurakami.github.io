// @ts-check
// Shared by the synchronisation script, the validation script and the Astro components.
//
// Two files, deliberately separate:
//   data/contributions.json          generated from the GitHub API; the sync script owns it entirely.
//   data/contributions-curated.json  written by hand; no script ever writes to it.
// They meet only here, through the stable identifier "owner/repo#number".

/** @typedef {"merged" | "open" | "draft" | "closed"} Status */
/**
 * @typedef {object} Contribution
 * @property {string} id
 * @property {string} repository
 * @property {string} owner
 * @property {string} repo
 * @property {number} number
 * @property {string} title
 * @property {string} url
 * @property {string | null} description
 * @property {"open" | "closed"} state
 * @property {boolean} draft
 * @property {boolean} merged
 * @property {string} createdAt
 * @property {string} updatedAt
 * @property {string | null} closedAt
 * @property {string | null} mergedAt
 * @property {string[]} labels
 * @property {string[]} stack Frameworks found in the repository's build files, then its main programming languages.
 */
/** @typedef {{ en?: string, pt?: string }} LocalizedText */
/**
 * @typedef {object} Curation
 * @property {boolean} [featured]
 * @property {boolean} [hidden]
 * @property {string} [category]
 * @property {string | LocalizedText} [description]
 * @property {string[]} [technologies]
 */

export const categories = [
  "documentation",
  "backend",
  "bug-fix",
  "feature",
  "refactoring",
  "testing",
  "tooling",
  "other",
];
export const maxDescriptionLength = 600;
/** A language counts as part of a repository's stack from this share of its code, at most three of them. */
export const languageShare = 0.1;
export const maxLanguages = 3;
export const maxStack = 5;

/** GitHub counts markup, style sheets, templates and data formats as languages. They are not programming
 * languages, so they never describe a repository's stack (they still count towards its total size). */
const notProgramming = new Set(
  ["html", "css", "scss", "sass", "less", "stylus", "markdown", "mdx", "tex", "xml", "xslt", "json", "yaml", "toml", "jinja", "liquid", "handlebars", "mustache", "ejs", "twig", "qute"],
);
/** The main programming languages from a `/languages` response (bytes per language), largest first. The
 * largest is always kept; the others need a meaningful share of the whole repository. Returns null when
 * the response is not usable.
 * @param {unknown} bytes @returns {string[] | null} */
export function selectLanguages(bytes) {
  if (!bytes || typeof bytes !== "object" || Array.isArray(bytes)) return null;
  const entries = Object.entries(/** @type {Record<string, unknown>} */ (bytes));
  if (entries.some(([, value]) => typeof value !== "number" || !(value >= 0))) return null;
  const all = /** @type {[string, number][]} */ (entries).filter(([, value]) => value > 0);
  const total = all.reduce((sum, [, value]) => sum + value, 0);
  const sorted = all
    .filter(([name]) => !notProgramming.has(name.toLowerCase()))
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return sorted
    .filter(([, value], index) => index === 0 || value / total >= languageShare)
    .slice(0, maxLanguages)
    .map(([name]) => name);
}

const namePattern = /^[a-zA-Z0-9_.-]{1,100}$/;
const idPattern = /^([a-zA-Z0-9_.-]{1,100})\/([a-zA-Z0-9_.-]{1,100})#([1-9][0-9]{0,8})$/;
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** @param {string} owner @param {string} repo @param {number} number */
export const contributionId = (owner, repo, number) => `${owner}/${repo}#${number}`;

/** merged wins over closed: a closed pull request is not necessarily a merged one.
 * @param {Pick<Contribution, "merged" | "state" | "draft">} pull @returns {Status} */
export function statusOf(pull) {
  if (pull.merged) return "merged";
  if (pull.state === "closed") return "closed";
  return pull.draft ? "draft" : "open";
}

/** A short plain-text excerpt of a pull request description: the first paragraph that is prose,
 * without headings, checklists, images or markup. Returns null when nothing usable remains.
 * @param {unknown} body @param {number} limit */
export function summarise(body, limit = 200) {
  if (typeof body !== "string") return null;
  const paragraphs = body
    .replace(/\r\n?/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .split(/\n\s*\n/);
  for (const raw of paragraphs) {
    const lines = raw
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !/^(#{1,6}\s|[-*+]\s*\[[ xX]\]|>|```|---+$|\|)/.test(line));
    const text = lines
      .join(" ")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/[`*_~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length < 12) continue;
    if (text.length <= limit) return text;
    const clipped = text.slice(0, limit);
    return `${clipped.slice(0, Math.max(clipped.lastIndexOf(" "), limit * 0.6)).trimEnd()}…`;
  }
  return null;
}

/** Projects one search result onto the stored shape. Nothing else from the response is kept.
 * @param {unknown} input @param {string} username @returns {Contribution | null} null when it is not
 * a public pull request in somebody else's repository. */
export function normalizePullRequest(input, username) {
  const item = /** @type {Record<string, any>} */ (input);
  if (!item || typeof item !== "object" || !item.pull_request) return null;
  const match = /^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)$/.exec(String(item.repository_url));
  if (!match || !namePattern.test(match[1]) || !namePattern.test(match[2]))
    throw new Error("Unexpected repository in the GitHub response");
  const [, owner, repo] = match;
  if (owner.toLowerCase() === username.toLowerCase()) return null;
  const number = item.number;
  const url = `https://github.com/${owner}/${repo}/pull/${number}`;
  if (!Number.isInteger(number) || number < 1 || item.html_url !== url)
    throw new Error("Unexpected pull request URL in the GitHub response");
  if (item.state !== "open" && item.state !== "closed") throw new Error("Unexpected pull request state");
  const mergedAt = item.pull_request.merged_at ?? null;
  /** @type {Contribution} */
  const contribution = {
    id: contributionId(owner, repo, number),
    repository: `${owner}/${repo}`,
    owner,
    repo,
    number,
    title: String(item.title ?? "").trim(),
    url,
    description: summarise(item.body, maxDescriptionLength),
    state: item.state,
    draft: item.draft === true,
    merged: mergedAt !== null,
    createdAt: String(item.created_at),
    updatedAt: String(item.updated_at),
    closedAt: item.closed_at ?? null,
    mergedAt,
    labels: [
      ...new Set(
        (Array.isArray(item.labels) ? item.labels : [])
          .map((/** @type {any} */ label) => (typeof label === "string" ? label : label?.name))
          .filter((/** @type {unknown} */ name) => typeof name === "string" && name),
      ),
    ].sort(),
    stack: [],
  };
  return validateContribution(contribution);
}

/** @param {Contribution} c */
function validateContribution(c) {
  const dates = [c.createdAt, c.updatedAt, ...(c.closedAt ? [c.closedAt] : []), ...(c.mergedAt ? [c.mergedAt] : [])];
  if (
    !c.title ||
    c.title.length > 300 ||
    !idPattern.test(c.id) ||
    c.id !== contributionId(c.owner, c.repo, c.number) ||
    dates.some((d) => !datePattern.test(d) || !Number.isFinite(Date.parse(d))) ||
    (c.description !== null && (typeof c.description !== "string" || c.description.length > maxDescriptionLength + 1)) ||
    !Array.isArray(c.stack) ||
    c.stack.length > maxStack ||
    c.stack.some((l) => typeof l !== "string" || !l || l.length > 50) ||
    c.labels.length > 50 ||
    c.labels.some((l) => typeof l !== "string" || l.length > 100) ||
    typeof c.draft !== "boolean" ||
    c.merged !== (c.mergedAt !== null) ||
    (c.merged && c.state !== "closed")
  )
    throw new Error(`Invalid contribution: ${c.id}`);
  return c;
}

/** Deterministic order: newest first, identifier as the tie-breaker.
 * @param {Contribution[]} list */
export const sortContributions = (list) =>
  [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));

/** @param {unknown} input @param {string} username */
export function validateContributions(input, username) {
  const data = /** @type {{ version: number, username: string, contributions: Contribution[] }} */ (input);
  if (!data || data.version !== 1 || data.username !== username || !Array.isArray(data.contributions))
    throw new Error("Unsupported contributions file");
  const seen = new Set();
  for (const contribution of data.contributions) {
    validateContribution(contribution);
    if (seen.has(contribution.id)) throw new Error(`Duplicate contribution: ${contribution.id}`);
    seen.add(contribution.id);
  }
  return data;
}

/** @param {unknown} input */
export function validateCuration(input) {
  const file = /** @type {{ version: number, contributions: Record<string, Curation> }} */ (input);
  if (!file || file.version !== 1 || !file.contributions || typeof file.contributions !== "object" || Array.isArray(file.contributions))
    throw new Error("Unsupported curated contributions file");
  for (const [id, entry] of Object.entries(file.contributions)) {
    const fail = (/** @type {string} */ why) => {
      throw new Error(`Invalid curated entry ${id}: ${why}`);
    };
    if (!idPattern.test(id)) fail("the key must look like owner/repo#123");
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("expected an object");
    const known = ["featured", "hidden", "category", "description", "technologies"];
    for (const key of Object.keys(entry)) if (!known.includes(key)) fail(`unknown field "${key}"`);
    for (const flag of /** @type {const} */ (["featured", "hidden"]))
      if (entry[flag] !== undefined && typeof entry[flag] !== "boolean") fail(`${flag} must be true or false`);
    if (entry.category !== undefined && !categories.includes(entry.category)) fail(`category must be one of ${categories.join(", ")}`);
    const description = entry.description;
    if (description !== undefined) {
      const texts = typeof description === "string" ? [description] : description && typeof description === "object" && !Array.isArray(description) ? Object.entries(description) : null;
      if (!texts) fail("description must be a string or { en, pt }");
      for (const text of /** @type {any[]} */ (texts)) {
        const [key, value] = Array.isArray(text) ? text : [undefined, text];
        if ((key !== undefined && key !== "en" && key !== "pt") || typeof value !== "string" || !value.trim() || value.length > 400)
          fail("descriptions must be non-empty text of at most 400 characters, keyed en or pt");
      }
    }
    if (
      entry.technologies !== undefined &&
      (!Array.isArray(entry.technologies) ||
        entry.technologies.length > 12 ||
        entry.technologies.some((/** @type {unknown} */ t) => typeof t !== "string" || !t.trim() || t.length > 40))
    )
      fail("technologies must be a list of up to 12 short names");
  }
  return file;
}

/** The curated description for a language. A description written in only one language is still shown
 * in the other, and reports the language it is written in so that it can be marked up as such.
 * @param {string | LocalizedText | undefined} description @param {"en" | "pt"} locale
 * @returns {{ text: string, lang?: "en" | "pt" } | null} */
export function localizedDescription(description, locale) {
  if (description === undefined) return null;
  if (typeof description === "string") return { text: description };
  if (description[locale]) return { text: description[locale] };
  const other = locale === "en" ? "pt" : "en";
  return description[other] ? { text: description[other], lang: other } : null;
}

/**
 * @typedef {Contribution & { status: Status, featured: boolean, category: string | null,
 *   technologies: string[], curated: { text: string, lang?: "en" | "pt" } | null }} Entry
 */
/** Joins the generated data with the curated metadata. Hidden entries are dropped; curated entries
 * that no longer match a pull request are ignored.
 * @param {{ contributions: Contribution[] }} data @param {{ contributions: Record<string, Curation> }} curation
 * @param {"en" | "pt"} locale
 * @returns {{ featured: Entry[], others: Entry[] }} */
export function buildContributions(data, curation, locale) {
  /** @type {Entry[]} */
  const entries = [];
  for (const contribution of sortContributions(data.contributions)) {
    const meta = curation.contributions[contribution.id] ?? {};
    if (meta.hidden) continue;
    entries.push({
      ...contribution,
      status: statusOf(contribution),
      featured: meta.featured === true,
      category: meta.category ?? null,
      // Curated technologies win; otherwise what was detected in the repository.
      technologies: meta.technologies ?? contribution.stack,
      curated: localizedDescription(meta.description, locale),
    });
  }
  return { featured: entries.filter((e) => e.featured), others: entries.filter((e) => !e.featured) };
}
