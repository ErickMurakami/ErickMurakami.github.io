# Open source contributions

Pull requests opened in other people's public repositories are collected from GitHub every day and shown on
the home page (one dropdown per repository) and on the Projects page.

## Files

| File | Written by | Purpose |
| --- | --- | --- |
| `data/contributions.json` | `scripts/contributions-sync.mjs` (never by hand) | Pull requests, status and detected stack. |
| `data/contributions-curated.json` | you | Optional metadata. A refresh never reads it for writing. |
| `.github/workflows/contributions.yml` | | Daily run (06:17 UTC) and manual `workflow_dispatch`. |

Run it locally with `npm run sync:contributions`. It is idempotent: with nothing new it prints
`Contributions unchanged.` and touches nothing. On a rate limit or error the previous data is kept.

When the daily run finds changes, it commits them and starts **Publish portfolio**, which validates and deploys
the current `main`. Without changes nothing is published. Setting `ENABLE_PAGES_DEPLOYMENT` to `false` stops this too.

## Status

Merged, In review (open), Draft and Closed come from GitHub. A pull request is only "Merged" when GitHub reports a merge
date; open ones are shown as in review, never as landed or failed.

## Stack of each repository

Detected automatically: frameworks (Quarkus, Spring Boot) from the shallowest `pom.xml` / `build.gradle`
files, then the main programming languages. Markup, style sheets and data formats (HTML, CSS, ...) are not
listed. A pull request's own `technologies` in the curated file replaces the detected stack.

## Curating

Keys are `owner/repo#number`. Every field is optional.

```json
{
  "version": 1,
  "contributions": {
    "quarkusio/quarkus#59326": {
      "featured": true,
      "hidden": false,
      "category": "documentation",
      "technologies": ["Quarkus", "Java"],
      "description": { "en": "Clarified the QuarkusTest callback order.", "pt": "Esclareci a ordem dos callbacks do QuarkusTest." }
    }
  }
}
```

- `description` is a string or `{ "en", "pt" }`. Without one, an excerpt of the pull request body is used.
- `category`: documentation, backend, bug-fix, feature, refactoring, testing, tooling, other.
- `hidden: true` removes it from the page; `featured: true` lists its repository first.
- `npm run validate:content` reports invalid fields and keys that match no pull request.
