import generated from "../../data/contributions.json";
import curated from "../../data/contributions-curated.json";
import {
  buildContributions,
  validateContributions,
  validateCuration,
} from "./contributions.mjs";
import type { Entry, Status } from "./contributions.mjs";
import { username } from "../../scripts/contributions-sync.mjs";

const data = validateContributions(generated, username);
const curation = validateCuration(curated);

export { username };
export type { Entry, Status };
export type Locale = "en" | "pt";

export const getContributions = (locale: Locale) =>
  buildContributions(data, curation, locale);

/** Every visible contribution, featured first, then by date. */
export const getAllContributions = (locale: Locale) => {
  const { featured, others } = getContributions(locale);
  return [...featured, ...others];
};

export const text = {
  en: {
    heading: "Open source contributions",
    lede: "Pull requests I have opened in other people’s public repositories, refreshed daily from GitHub.",
    featured: "Featured",
    more: "More contributions",
    history: "All pull requests on GitHub",
    all: "All contributions",
    empty: "No public pull requests to list yet.",
    status: { merged: "Merged", open: "In review", draft: "Draft", closed: "Closed" },
    since: { merged: "", open: "Opened ", draft: "Opened ", closed: "Closed " },
    // Counts in a repository summary: "2 merged", "1 open".
    count: {
      merged: ["merged", "merged"],
      open: ["in review", "in review"],
      draft: ["draft", "drafts"],
      closed: ["closed", "closed"],
    },
    pullRequests: ["pull request", "pull requests"],
    categories: {
      documentation: "Documentation",
      backend: "Backend",
      "bug-fix": "Bug fix",
      feature: "Feature",
      refactoring: "Refactoring",
      testing: "Testing",
      tooling: "Tooling",
      other: "Other",
    },
  },
  pt: {
    heading: "Contribuições open source",
    lede: "Pull requests que abri em repositórios públicos de outras pessoas, atualizados diariamente a partir do GitHub.",
    featured: "Em destaque",
    more: "Mais contribuições",
    history: "Todos os pull requests no GitHub",
    all: "Todas as contribuições",
    empty: "Ainda não há pull requests públicos para listar.",
    status: { merged: "Mesclado", open: "Em revisão", draft: "Rascunho", closed: "Fechado" },
    since: { merged: "", open: "Aberto em ", draft: "Aberto em ", closed: "Fechado em " },
    count: {
      merged: ["mesclado", "mesclados"],
      open: ["em revisão", "em revisão"],
      draft: ["rascunho", "rascunhos"],
      closed: ["fechado", "fechados"],
    },
    pullRequests: ["pull request", "pull requests"],
    categories: {
      documentation: "Documentação",
      backend: "Backend",
      "bug-fix": "Correção de bug",
      feature: "Funcionalidade",
      refactoring: "Refatoração",
      testing: "Testes",
      tooling: "Ferramentas",
      other: "Outros",
    },
  },
} as const;

export const otherLocale = (locale: Locale): Locale => (locale === "pt" ? "en" : "pt");

const formatDate = (iso: string, locale: Locale) =>
  new Date(iso).toLocaleDateString(locale === "pt" ? "pt-BR" : "en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** The date that matters for the state: when it was merged, closed or opened. */
export const dateLine = (entry: Entry, locale: Locale) => {
  const iso =
    entry.status === "merged"
      ? entry.mergedAt!
      : entry.status === "closed"
        ? (entry.closedAt ?? entry.updatedAt)
        : entry.createdAt;
  return `${text[locale].since[entry.status]}${formatDate(iso, locale)}`;
};

export const categoryLabel = (entry: Entry, locale: Locale) =>
  entry.category
    ? text[locale].categories[entry.category as keyof typeof text.en.categories]
    : undefined;

/** One repository and its pull requests, for the grouped (dropdown) view. */
export interface RepositoryGroup {
  repository: string;
  entries: Entry[];
  featured: boolean;
}
/** Groups by repository. Repositories with a featured contribution come first; otherwise the most
 * recently opened pull request decides the order. */
export const groupByRepository = (entries: Entry[]): RepositoryGroup[] => {
  const groups = new Map<string, RepositoryGroup>();
  for (const entry of entries) {
    const group = groups.get(entry.repository) ?? { repository: entry.repository, entries: [], featured: false };
    group.entries.push(entry);
    group.featured ||= entry.featured;
    groups.set(entry.repository, group);
  }
  const newest = (group: RepositoryGroup) => group.entries.map((e) => e.createdAt).sort().at(-1)!;
  return [...groups.values()].sort(
    (a, b) => Number(b.featured) - Number(a.featured) || newest(b).localeCompare(newest(a)) || a.repository.localeCompare(b.repository),
  );
};

/** "3 pull requests", and "2 merged · 1 open". */
export const summaryLine = (group: RepositoryGroup, locale: Locale) => {
  const t = text[locale];
  const n = group.entries.length;
  const counts = (["merged", "open", "draft", "closed"] as const)
    .map((status) => [status, group.entries.filter((e) => e.status === status).length] as const)
    .filter(([, count]) => count > 0)
    .map(([status, count]) => `${count} ${t.count[status][count === 1 ? 0 : 1]}`);
  return { total: `${n} ${t.pullRequests[n === 1 ? 0 : 1]}`, statuses: counts.join(" · ") };
};

/** The technologies of a repository's contributions, without repeats, in the order they appear. */
export const groupTechnologies = (group: RepositoryGroup) => [
  ...new Set(group.entries.flatMap((entry) => entry.technologies)),
];
