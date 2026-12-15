---
title: "Quarkus Portfolio RAG Advisor"
repo: "quarkus-portfolio-rag-advisor"
description: "Aplicação experimental de RAG que indexa READMEs do GitHub no PostgreSQL com pgvector e recupera evidências sobre o portfólio de um desenvolvedor por busca semântica."
focus: "Busca vetorial e RAG"
stack: ["Java 21", "Quarkus", "PostgreSQL", "pgvector", "LangChain4j", "Gemini Embeddings", "Groq", "Flyway"]
order: 6
---

## Visão geral

Declarar uma stack não demonstra experiência prática. Esta prova de conceito separa as habilidades declaradas das evidências nos repositórios: ela ingere READMEs públicos do GitHub, divide o texto em chunks, gera embeddings com o Gemini e armazena os vetores no PostgreSQL com pgvector. As perguntas passam pelo mesmo processo de embedding e são comparadas aos chunks armazenados por similaridade de cosseno.

Recuperação e geração de resposta são etapas separadas. O Retrieval Explorer devolve diretamente os chunks encontrados; o Portfolio Advisor envia o texto recuperado a um modelo de chat compatível com Groq e devolve uma resposta com referências de fonte montadas pelo backend. Uma API REST e uma pequena interface Qute expõem ambos.

## Problema

Avaliar o que os repositórios de uma pessoa realmente sustentam exige ler muitos READMEs. Este projeto investiga se a recuperação semântica consegue destacar os trechos relevantes para uma pergunta e como a estratégia de recuperação altera o que é devolvido. A análise se limita à documentação dos READMEs; o código-fonte dos repositórios não é lido nem auditado.

## Arquitetura

Ingestão e recuperação são caminhos separados que se encontram em uma única tabela. Ambos rodam em uma só aplicação Quarkus; apenas o PostgreSQL e os dois provedores de IA são externos.

<div class="case-diagram-scroll" role="region" aria-label="Diagrama de arquitetura; role para os lados em telas pequenas" tabindex="0"><img class="case-diagram" src="/projects/quarkus-portfolio-rag-advisor/architecture-pt.svg" alt="Ingestão: os READMEs do GitHub são divididos em chunks, transformados em embeddings pelo Gemini e armazenados no PostgreSQL com pgvector. Recuperação: a pergunta gera um embedding, é comparada por similaridade de cosseno no modo FOCUSED ou OVERVIEW, e os chunks recuperados seguem para um modelo Groq, que produz a resposta com fontes. O PDF de currículo gera apenas um rascunho de perfil e não é indexado." width="940" height="540" loading="lazy" /></div>

## Decisões técnicas

- **PostgreSQL + pgvector:** texto do chunk, metadados e o embedding `VECTOR(1024)` ficam na mesma tabela. Filtro e ordenação por cosseno rodam em uma única consulta SQL, sem um armazenamento vetorial separado para operar.
- **Chunking:** divisão nos cabeçalhos Markdown e, depois, a cada 2.000 caracteres com 200 de overlap. A pergunta encontra o trecho que a responde, e não um README inteiro.
- **Mesmo modelo para documentos e consultas:** `gemini-embedding-001` com 1.024 dimensões, e os tipos de tarefa `RETRIEVAL_DOCUMENT` e `RETRIEVAL_QUERY`.
- **FOCUSED:** os chunks mais próximos, sem limite por fonte. Um repositório pode dominar o resultado.
- **OVERVIEW:** no máximo dois chunks por fonte, para resultados mais diversos. Pode deixar contexto útil de fora.
- **Limites comuns:** os dois modos devolvem até oito chunks com similaridade de pelo menos 0,68.
- **Sem HNSW nem IVFFlat:** existem apenas índices por desenvolvedor e escopo. Cada consulta cobre os chunks de um desenvolvedor, então as distâncias são calculadas sobre esse subconjunto. É uma escolha para esta escala, não um resultado medido.
- **Ingestão separada da recuperação:** jobs persistidos geram o embedding de cada documento uma vez. A pergunta gera apenas o embedding da consulta.

## Detalhes da implementação

`DocumentChunkingService` implementa a divisão, e `DocumentChunkRepository` contém o SQL nativo das duas estratégias, usando uma window function para limitar os chunks por fonte no OVERVIEW. O LangChain4j fornece o modelo de embeddings do Gemini e o cliente de chat compatível com Groq; o backend, e não o modelo, monta a lista de fontes e filtra os repositórios relacionados.

## Compromissos técnicos

O que cada custo significa na prática. As notas da apresentação do autor tratam esses pontos da mesma forma, e nenhuma precisão ou recall foi medida.

- **Tamanho do chunk:** 2.000 caracteres com 200 de overlap foi uma escolha empírica. Chunks grandes diluem a resposta, pequenos perdem contexto. Mudar o valor exige reingestão.
- **Modelo de embeddings:** vetores de modelos diferentes não são comparáveis e a coluna é fixa em 1.024 dimensões. Trocar de modelo significa reindexar tudo.
- **Threshold e Top-K:** 0,68 e oito chunks são constantes no código, e o threshold não foi calibrado.
- **Similaridade não é relevância:** o cosseno ordena os resultados. Não é nível de confiança, e um chunk próximo ainda pode ser inútil.
- **Captura real:** para uma pergunta sobre multitenancy, o FOCUSED devolveu oito chunks de um único repositório e o OVERVIEW, três chunks de dois. Mais diversidade não significou mais relevância.
- **Apenas busca vetorial:** sem busca híbrida. Identificadores e termos exatos são mais bem atendidos por busca lexical ou full-text.
- **Custo e latência:** cada pergunta chama o provedor de embeddings, e o Advisor acrescenta uma chamada ao modelo de geração.
- **Reingestão:** o README é substituído por inteiro. Evita chunks obsoletos, mas recalcula os embeddings do documento todo.
- **Privacidade:** o filtro de escopo acontece no SQL, mas o texto dos chunks ainda chega aos provedores de IA. Não há autenticação; a API é limitada ao desenvolvimento local.
- **Evidência de README é evidência fraca:** uma afirmação em um README não prova que a implementação existe. O código-fonte não é analisado.

## Testes e qualidade

Testes unitários cobrem os serviços de recuperação, análise e ingestão. `DocumentChunkRepositoryTest` executa o SQL real em um contêiner descartável de PostgreSQL 17 com pgvector, cobrindo ordenação, o limite do threshold e o limite por fonte do OVERVIEW. Ele é ignorado quando não há runtime de contêineres. O GitHub Actions executa a verificação Maven. Esses testes foram inspecionados, não executados neste portfólio, e nenhum número de benchmark ou de qualidade de recuperação é afirmado.

## Melhorias

Avaliar a qualidade da recuperação e calibrar o threshold; tornar os limites configuráveis; adicionar indexação aproximada somente se bases maiores exigirem; adicionar autenticação e isolamento de dados antes de qualquer uso hospedado; e incluir evidências do código-fonte além dos READMEs. São direções, não capacidades atuais.

## Evidências no código

- [README.md](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/README.md)
- [pom.xml](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/pom.xml)
- [compose.yml](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/compose.yml)
- [src/main/java/dev/erickmurakami/portfolio/application/services/DocumentChunkingService.java](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/src/main/java/dev/erickmurakami/portfolio/application/services/DocumentChunkingService.java)
- [src/main/java/dev/erickmurakami/portfolio/infrastructure/repository/DocumentChunkRepository.java](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/src/main/java/dev/erickmurakami/portfolio/infrastructure/repository/DocumentChunkRepository.java)
- [src/main/resources/db/migration/V2__document_embeddings.sql](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/src/main/resources/db/migration/V2__document_embeddings.sql)
- [.github/workflows/ci.yml](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/.github/workflows/ci.yml)
- [docs/presentation/speaker-notes.md](https://github.com/ErickMurakami/quarkus-portfolio-rag-advisor/blob/73640ca/docs/presentation/speaker-notes.md)
