import { readFile, readdir } from "node:fs/promises";
import { validatePublication, validateSnapshot } from "./github-sync.mjs";
import { username } from "./contributions-sync.mjs";
import { validateContributions, validateCuration } from "../src/lib/contributions.mjs";
const policy = validatePublication(
  JSON.parse(await readFile("data/publication.json", "utf8")),
);
const snapshot = validateSnapshot(
  JSON.parse(await readFile("data/github-projects.json", "utf8")),
  policy.owner,
);
if (snapshot.projects.some((r) => !policy.approved.includes(r.name)))
  throw new Error("Snapshot contains an unapproved repository");
const research = JSON.parse(await readFile("research/projects.json", "utf8"));
const required = [
  "Overview",
  "Problem",
  "Architecture",
  "Key technical decisions",
  "Implementation details",
  "Trade-offs",
  "Testing and quality",
  "Improvements",
  "Source evidence",
];
for (const file of await readdir("src/content/projects")) {
  if (!file.endsWith(".md")) continue;
  const body = await readFile(`src/content/projects/${file}`, "utf8");
  const name = JSON.parse(body.match(/^repo: (.+)$/m)?.[1] ?? "null");
  const evidence = research.find((r) => r.name === name && r.public === true);
  if (!evidence || !policy.approved.includes(name))
    throw new Error(`Unapproved curated project: ${file}`);
  for (const heading of required)
    if (!body.includes(`## ${heading}\n`))
      throw new Error(`Missing ${heading}: ${file}`);
  if (
    !body.includes(
      `https://github.com/${policy.owner}/${name}/blob/${evidence.revision}/`,
    )
  )
    throw new Error(`Missing pinned source: ${file}`);
}
console.log(
  "Publication policy, metadata snapshot and curated evidence validated.",
);

const sourceFiles = (await readdir("src/content/projects")).filter((file) =>
  file.endsWith(".md"),
);
const translatedFiles = (await readdir("src/content/projects-pt")).filter(
  (file) => file.endsWith(".md"),
);
if (
  JSON.stringify(sourceFiles.sort()) !== JSON.stringify(translatedFiles.sort())
)
  throw new Error("Missing project translation");
for (const file of sourceFiles) {
  const original = await readFile(`src/content/projects/${file}`, "utf8");
  const translated = await readFile(`src/content/projects-pt/${file}`, "utf8");
  const links = (text) => text.match(/https:\/\/github.com\/[^\s)]+/g) ?? [];
  if (JSON.stringify(links(original)) !== JSON.stringify(links(translated)))
    throw new Error(`Evidence mismatch: ${file}`);
  for (const heading of [
    "Visão geral",
    "Problema",
    "Arquitetura",
    "Decisões técnicas",
    "Detalhes da implementação",
    "Compromissos técnicos",
    "Testes e qualidade",
    "Melhorias",
    "Evidências no código",
  ])
    if (!translated.includes(`## ${heading}\n`))
      throw new Error(`Incomplete translation: ${file}`);
}
console.log(
  "Portuguese case studies match English routes and source evidence.",
);
console.log(
  "Articles may be published independently in English or Portuguese.",
);

const contributions = validateContributions(
  JSON.parse(await readFile("data/contributions.json", "utf8")),
  username,
);
const curation = validateCuration(
  JSON.parse(await readFile("data/contributions-curated.json", "utf8")),
);
const known = new Set(contributions.contributions.map((c) => c.id));
for (const id of Object.keys(curation.contributions))
  if (!known.has(id))
    console.warn(`Curated contribution ${id} does not match a collected pull request (kept, not shown).`);
console.log("Open source contributions and curated metadata validated.");
