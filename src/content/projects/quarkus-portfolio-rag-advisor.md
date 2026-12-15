---
title: "Quarkus Portfolio RAG Advisor"
repo: "quarkus-portfolio-rag-advisor"
description: "Experimental RAG application that indexes GitHub READMEs in PostgreSQL with pgvector and retrieves evidence about a developer's portfolio through semantic search."
focus: "Vector search & RAG"
stack: ["Java 21", "Quarkus", "PostgreSQL", "pgvector", "LangChain4j", "Gemini Embeddings", "Groq", "Flyway"]
order: 6
---

## Overview

A declared technology stack does not demonstrate practical experience. This proof of concept keeps declared skills separate from repository evidence: it ingests public GitHub READMEs, splits them into chunks, embeds them with Gemini and stores the vectors in PostgreSQL with pgvector. Questions are embedded the same way and matched against the stored chunks by cosine similarity.

Retrieval and answer generation are separate steps. The Retrieval Explorer returns the matching chunks directly; the Portfolio Advisor passes the retrieved text to a Groq-compatible chat model and returns an answer with backend-built source references. A REST API and a small Qute interface expose both.

## Problem

Judging what a developer's repositories actually support means reading many READMEs. This project explores whether semantic retrieval can surface the relevant passages for a question, and how the retrieval strategy changes what is returned. It analyses README documentation only; it does not read or audit the repositories' source code.

## Architecture

Ingestion and retrieval are separate paths that meet in one table. Both run inside a single Quarkus application; only PostgreSQL and the two AI providers are external.

<div class="case-diagram-scroll" role="region" aria-label="Architecture diagram; scroll sideways on small screens" tabindex="0"><img class="case-diagram" src="/projects/quarkus-portfolio-rag-advisor/architecture-en.svg" alt="Ingestion: GitHub READMEs are chunked, embedded with Gemini and stored in PostgreSQL with pgvector. Retrieval: a question is embedded, matched by cosine similarity in FOCUSED or OVERVIEW mode, and the retrieved chunks are sent to a Groq model to produce an answer with sources. A résumé PDF produces a profile draft and is not indexed." width="940" height="540" loading="lazy" /></div>

## Key technical decisions

- **PostgreSQL + pgvector:** chunk text, metadata and the `VECTOR(1024)` embedding share one table. Filtering and cosine ranking run in a single SQL query, with no separate vector store to operate.
- **Chunking:** split at Markdown headings, then at 2,000 characters with 200 of overlap. A question matches the passage that answers it, not a whole README.
- **Same model for documents and queries:** `gemini-embedding-001` at 1,024 dimensions, with `RETRIEVAL_DOCUMENT` and `RETRIEVAL_QUERY` task types.
- **FOCUSED:** the nearest chunks, with no per-source cap. One repository can dominate the result.
- **OVERVIEW:** at most two chunks per source, for more diverse results. It can leave out useful context.
- **Shared limits:** both modes return up to eight chunks with similarity of at least 0.68.
- **No HNSW or IVFFlat:** only developer and scope indexes exist. Each query covers one developer's chunks, so distances are computed over that subset. This is a choice for this scale, not a measured result.
- **Ingestion apart from retrieval:** persisted jobs embed each document once. A question only embeds the query.

## Implementation details

`DocumentChunkingService` implements the splitting, and `DocumentChunkRepository` holds the native SQL for both strategies, using a window function to cap chunks per source in OVERVIEW. LangChain4j provides the Gemini embedding model and the Groq-compatible chat client; the backend, not the model, builds the list of sources and filters related repositories.

## Trade-offs

What each cost means in practice. The author's presentation notes frame them the same way, and no precision or recall was measured.

- **Chunk size:** 2,000 characters with 200 of overlap was an empirical choice. Large chunks dilute the answer, small ones lose context. Changing it means re-ingesting.
- **Embedding model:** vectors from different models are not comparable and the column is fixed at 1,024 dimensions. A new model means re-indexing everything.
- **Threshold and Top-K:** 0.68 and eight chunks are constants in the code, and the threshold is not calibrated.
- **Similarity is not relevance:** cosine similarity orders results. It is not a confidence level, and a close chunk can still be useless.
- **Captured run:** for one multitenancy question, FOCUSED returned eight chunks from a single repository and OVERVIEW three chunks from two. More diversity did not mean more relevance.
- **Vector search only:** no hybrid search. Identifiers and exact terms are better served by lexical or full-text search.
- **Cost and latency:** each question calls the embeddings provider, and the Advisor adds a call to the generation model.
- **Re-ingestion:** a README is replaced as a whole. It avoids stale chunks but re-embeds the entire document.
- **Privacy:** scope filtering happens in SQL, but chunk text still reaches the AI providers. There is no authentication; the API is limited to local development.
- **README evidence is weak evidence:** a claim in a README does not prove the implementation exists. The source code is not analysed.

## Testing and quality

Unit tests cover retrieval, analysis and ingestion services. `DocumentChunkRepositoryTest` runs the real SQL against a disposable pgvector PostgreSQL 17 container, covering ranking, the threshold boundary and the OVERVIEW source cap. It is skipped when no container runtime is available. GitHub Actions runs the Maven verification. These tests were inspected, not run for this portfolio, and no benchmark or retrieval-quality figures are claimed.

## Improvements

Evaluate retrieval quality and calibrate the threshold; make the limits configurable; add approximate indexing only if larger datasets require it; add authentication and data isolation before any hosted use; and bring in source-code evidence beyond READMEs. These are directions, not current capabilities.

## Source evidence

- [README.md](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/README.md)
- [pom.xml](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/pom.xml)
- [compose.yml](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/compose.yml)
- [src/main/java/dev/erickmurakami/portfolio/application/services/DocumentChunkingService.java](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/src/main/java/dev/erickmurakami/portfolio/application/services/DocumentChunkingService.java)
- [src/main/java/dev/erickmurakami/portfolio/infrastructure/repository/DocumentChunkRepository.java](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/src/main/java/dev/erickmurakami/portfolio/infrastructure/repository/DocumentChunkRepository.java)
- [src/main/resources/db/migration/V2__document_embeddings.sql](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/src/main/resources/db/migration/V2__document_embeddings.sql)
- [.github/workflows/ci.yml](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/.github/workflows/ci.yml)
- [docs/presentation/speaker-notes.md](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/docs/presentation/speaker-notes.md)
