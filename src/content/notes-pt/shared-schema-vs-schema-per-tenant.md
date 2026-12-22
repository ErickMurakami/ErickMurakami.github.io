---
title: "Shared Schema vs. Schema-per-Tenant: Como Escolher a Estratégia de Multitenancy"
description: "Uma comparação prática entre isolamento, exportação de dados e custos de migração, com uma implementação em Java e Quarkus como referência."
date: 2026-11-23
category: "Arquitetura de banco de dados"
draft: false
localOnly: false
socialImage: "/articles/schema-per-tenant/social-card-pt.png"
socialImageAlt: "Card do artigo: Shared Schema vs. Schema-per-Tenant: Como Escolher a Estratégia de Multitenancy. Linhas compartilhadas com tenant_id comparadas a um schema para cada tenant."
---

[Read in English](/blog/shared-schema-vs-schema-per-tenant/).

## O problema de multitenancy

Imagine um SaaS B2B que atende 50 organizações no mesmo backend. Cada uma possui clientes, pedidos e faturas. O login identifica o usuário, mas não garante que as operações seguintes acessem somente os registros da organização correta.

Como organizar os dados, onde aplicar o isolamento e como migrar, exportar ou arquivar as informações? Essas decisões afetam tanto os repositórios quanto os procedimentos de suporte.

Em **shared schema**, os tenants compartilham tabelas. Em **schema-per-tenant**, cada um possui um namespace de tabelas de negócio. A segunda estratégia pode facilitar operações individuais do ciclo de vida dos dados, mas o benefício precisa justificar a coordenação adicional.

Desenvolvi o [exemplo em Quarkus](https://github.com/ErickMurakami/quarkus-schema-per-tenant) para explorar como o isolamento muda quando o Hibernate seleciona um schema PostgreSQL em vez de usar filtros de tenant nos repositórios. Ele implementa acesso a clientes com schema-per-tenant. Pedidos, faturas e exportações abaixo são exemplos arquiteturais, não funcionalidades da demo.

## Shared Schema: tabelas compartilhadas, modelo comum

Uma estrutura conceitual seria:

```text
public
├── customers
├── orders
└── invoices
```

As tabelas de negócio possuem um discriminador como `tenant_id`. Uma consulta delimitada por tenant pode ser:

```sql
SELECT id, name
FROM customers
WHERE tenant_id = :tenantId;
```

O onboarding geralmente cria metadados, sem novas tabelas de negócio. Um conjunto de migrações atualiza o modelo comum, com menos tabelas, índices e sequências para administrar. Relatórios autorizados entre organizações podem agregar as tabelas diretamente: uma vantagem quando muitos tenants usam o mesmo produto.

O isolamento precisa cobrir leituras, escritas, joins, operações em lote e ferramentas administrativas. Com delimitação apenas na aplicação, esquecer um filtro pode expor outra organização. Relacionamentos também exigem proteção: um pedido não deve referenciar o cliente de outro tenant. Restrições que considerem a organização e verificações de acesso devem apoiar o modelo.

O PostgreSQL oferece [Row Level Security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html), ou RLS, para controlar o acesso às linhas no banco, sem exigir um predicado explícito de `tenant_id` em cada consulta. Políticas, contexto confiável e permissões precisam atuar juntos. Superusuários e papéis `BYPASSRLS` ignoram RLS; proprietários normalmente também. A demo não implementa RLS.

Extrair um tenant exige identificar linhas relacionadas em várias tabelas. Índices e recursos compartilhados também pedem planejamento: um cliente muito ativo pode afetar os demais. Limites de consultas, indexação e capacidade importam nas duas estratégias.

<a class="article-diagram" href="/articles/schema-per-tenant/architecture-comparison.svg"><img src="/articles/schema-per-tenant/architecture-comparison.svg" alt="Linhas de customers identificadas por tenant_id em tabelas compartilhadas, ao lado de tabelas customers separadas em tenant_a e tenant_b." loading="lazy" width="900" height="690" /></a>

*A fronteira de propriedade aparece nas linhas à esquerda e nos namespaces das tabelas à direita. Nenhum dos desenhos representa infraestrutura fisicamente separada.*

## Schema-per-Tenant: um namespace por organização

Com schema-per-tenant, cada organização tem suas próprias tabelas de negócio:

```text
public
└── app_users

tenant_a
├── customers
├── orders
└── invoices

tenant_b
├── customers
├── orders
└── invoices
```

**Pedidos e faturas são conceituais neste exemplo.** A implementação real contém somente `app_users` compartilhada e as duas tabelas `customers` dos tenants.

A estrutura torna a propriedade dos dados visível. Cada tenant possui tabelas e índices próprios, enquanto o ORM reutiliza entidades e consultas com o contexto selecionado. Esse agrupamento ajuda a direcionar inspeções, exportações lógicas e arquivamento.

Administrar essas tabelas exige trabalho: novos objetos e permissões no onboarding e alterações de modelo em todos os schemas de tenant.

Considere uma migração hipotética em 200 schemas: 199 são atualizados e um falha. Temporariamente, os tenants ficam em versões diferentes. É necessário acompanhar o progresso, diagnosticar a falha e repetir a operação com segurança, mantendo a aplicação compatível durante a atualização parcial. Uma operação para um cliente pode ficar mais simples; alterar todos exige mais coordenação.

A quantidade de objetos cresce com os tenants e o modelo. Relatórios entre organizações podem exigir consultas a vários schemas ou uma estrutura analítica. Filas e jobs precisam carregar uma identidade de tenant validada e estabelecer seu contexto de persistência; a demo não implementa esses fluxos.

**Schema-per-tenant oferece isolamento lógico e estrutural, não físico.** Processamento, memória, armazenamento e domínios de falha continuam compartilhados. Índices separados ajudam em certas manutenções, mas não garantem consultas mais rápidas nem eliminam disputa por recursos.

## Um teste prático: exportar os dados de um tenant

Um cliente está migrando para outra plataforma e solicita uma exportação lógica completa dos seus dados. Quanto trabalho daria exportar apenas os dados desse cliente?

### Extração de tabelas compartilhadas

Suponha que `customers`, `orders` e `invoices` contenham várias organizações. Exportar uma exige selecionar suas linhas nas tabelas relevantes e preservar os relacionamentos, incluindo itens de fatura, anexos e referências históricas.

Comece pelas tabelas do tenant, seus relacionamentos e dados compartilhados. Um join incompleto não pode incluir outra organização. Defina como representar registros compartilhados, como moedas ou catálogos, no resultado.

Use um snapshot consistente e uma política de corte. Ler clientes agora e pedidos depois pode produzir pais ausentes ou totais incoerentes durante escritas concorrentes. Um formato portável também pode exigir conversão de identificadores e documentação dos campos.

Selecionar schemas no PostgreSQL não extrai as linhas de um tenant das tabelas compartilhadas. Um dump de `public` abrange objetos comuns. Um procedimento próprio ou consultas `COPY` podem funcionar, mas precisam implementar a delimitação do tenant.

### Exportação de um schema de tenant

Se as tabelas de negócio ficam em `tenant_a`, o namespace já agrupa muitos dos objetos necessários. Um comando concreto, usando os nomes de banco e papel da demo, seria:

```bash
pg_dump \
  -U quarkus \
  -d multitenant \
  -n tenant_a \
  -Fc \
  -f tenant_a.dump
```

`-n tenant_a` seleciona objetos desse schema, `-Fc` escolhe o formato custom e `-f` define o arquivo. A conexão e a autenticação devem corresponder ao ambiente. O comando ilustra uma ferramenta PostgreSQL; a demo não oferece um endpoint de exportação.

O arquivo pode depender de outros schemas e de dados de `public`. Papéis globais ficam fora; propriedade e grants podem exigir papéis no destino. Arquivos, object storage e serviços externos precisam de tratamento separado. A [documentação de pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) explica esses limites de seleção.

<a class="article-diagram" href="/articles/schema-per-tenant/tenant-data-export.svg"><img src="/articles/schema-per-tenant/tenant-data-export.svg" alt="Extração de linhas e preservação de relacionamentos em shared schema comparadas à seleção de tenant_a com pg_dump." loading="lazy" width="900" height="760" /></a>

*A estrutura por schema simplifica a seleção de objetos. Nas duas estratégias, é preciso delimitar o conteúdo, tratar dependências e validar o resultado no destino.*

### O sucesso precisa ser definido no destino

O sucesso é reconstruir os registros e relacionamentos acordados no destino. Defina se a entrega será um arquivo PostgreSQL compatível com a aplicação ou um pacote de intercâmbio portável.

Confira os registros esperados, verifique relacionamentos e ensaie a importação em um destino descartável. Coordene escritas na troca definitiva de plataforma e verifique a entrega dos recursos externos.

Selecionar o schema simplifica o agrupamento, não toda a migração. `pg_restore` não é uma solução universal de transferência de tenants, e exportação lógica não substitui recuperação de desastres: objetivos de recuperação, infraestrutura e ensaios continuam necessários.

## Isolamento e segurança: quatro conceitos diferentes

Facilitar a exportação não significa reforçar o controle de acesso. **Isolamento lógico** mantém a operação nos dados do tenant correto. **Isolamento estrutural** separa namespaces. **Controle de acesso** define operações permitidas. **Isolamento físico** separa infraestrutura.

Shared schema pode aplicar isolamento de linhas com RLS. Schemas separados permitem acesso cruzado quando o papel possui privilégios suficientes, como explica o [modelo PostgreSQL](https://www.postgresql.org/docs/17/ddl-schemas.html). Selecionar o contexto e controlar o acesso são responsabilidades distintas.

Valide a assinatura do JWT e as restrições relevantes, depois autorize o usuário para a organização escolhida. Um token autêntico não comprova, sozinho, vínculo atual com o tenant ou permissão para qualquer operação.

Suporte e relatórios privilegiados exigem autorização, auditoria e credenciais restritas. O contexto deve permanecer correto no reúso de conexões e no processamento em segundo plano.

As perguntas recorrentes são:

- **Shared Schema:** esta operação está restrita às linhas do tenant correto?
- **Schema-per-Tenant:** esta operação está executando no contexto do tenant correto?

Nenhuma estratégia elimina bugs de isolamento. Elas concentram responsabilidades importantes em pontos diferentes.

## Como a demonstração Quarkus funciona

Para explorar essas responsabilidades, usei Java 25, Quarkus, Hibernate ORM, PostgreSQL, Flyway e SmallRye JWT, com JUnit, REST Assured e Testcontainers nos testes. O [POM](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/pom.xml) lista as dependências.

```text
POST /auth/login
        ↓
public.app_users
        ↓
JWT assinado contendo claim tenant
        ↓
GET /customers (Bearer token)
        ↓
Validação JWT → SecurityIdentity
        ↓
JwtTenantResolver → Hibernate ORM
        ↓
Schema PostgreSQL do tenant selecionado
```

O login anônimo resolve para `public`, onde [User.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/model/User.java) mapeia `app_users`. [AuthService.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/service/AuthService.java) busca o e-mail, confere a senha fixa `password` e assina um JWT com subject, e-mail, grupo `user` e a claim `tenant` obtida do `tenant_schema` armazenado.

Com escopo de requisição, [JwtTenantResolver.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/tenancy/JwtTenantResolver.java) exige um principal JWT autenticado e verifica `tenant` no conjunto `public`, `tenant_a`, `tenant_b`. Contextos ou claims inválidos são proibidos. Essa lista valida nomes suportados, não o vínculo atual do usuário com a organização.

<a class="article-diagram" href="/articles/schema-per-tenant/tenant-routing.svg"><img src="/articles/schema-per-tenant/tenant-routing.svg" alt="Requisição HTTP autenticada passando pela validação JWT, resolução do tenant e Hibernate ORM até um único schema selecionado." loading="lazy" width="900" height="840" /></a>

*Cada requisição de clientes resolve um schema. O resolver usa uma identidade já autenticada; ele próprio não verifica a assinatura do JWT.*

[application.properties](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/resources/application.properties) habilita multitenancy `SCHEMA` no Hibernate, verificação JWT e Flyway na inicialização. [Customer.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/model/Customer.java) mapeia `customers` sem fixar schema. Assim, [CustomerRepository.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/repository/CustomerRepository.java) executa:

```java
em.createQuery(
    "SELECT c FROM Customer c ORDER BY c.id",
    Customer.class
).getResultList();
```

Sem predicado `tenant_id`, a correção depende da resolução autenticada e do contexto do Hibernate. A [migração inicial](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/resources/db/migration/V1__initial_schema.sql) cria e popula os dois schemas explicitamente. Não há provisionamento automático ou orquestração de migrações por tenant; todos usam um datasource com as mesmas credenciais.

### O que os testes de integração demonstram

[TenantIsolationIT.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/test/java/dev/erick/multitenancy/integration/TenantIsolationIT.java) autentica John em `tenant_a` e Jane em `tenant_b`. Ambos usam `/customers`. Depois de verificar os dados iniciais, o teste cria um cliente com nome único usando o token de John: a listagem dele inclui o registro, a de Jane não. Sem autenticação, a consulta retorna 401.

[IntegrationTestResource.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/test/java/dev/erick/multitenancy/integration/IntegrationTestResource.java) inicia PostgreSQL 17 com Testcontainers ou usa um banco fornecido, gerando chaves RSA temporárias quando os caminhos não são informados. O [workflow de CI](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/.github/workflows/ci.yml) executa `mvn -B -ntp verify` com PostgreSQL 17 e Temurin 25. A suíte exercita HTTP, assinatura e validação JWT, Flyway e persistência reais.

Os testes pelos endpoints demonstram o caminho implementado, não todas as falhas possíveis. Vínculos revogados, SQL privilegiado e jobs exigem controles próprios. A senha fixa é inadequada para produção; este é um exemplo educacional.

## Um guia para a decisão arquitetural

| Fator de decisão | Shared Schema | Schema-per-Tenant |
| --- | --- | --- |
| Onboarding | Geralmente criação de metadados | Provisionamento de schema e objetos |
| Migrações de banco | Centralizadas nas tabelas comuns | Coordenadas entre schemas |
| Organização dos dados | Tabelas compartilhadas com identificação de proprietário | Namespaces separados por tenant |
| Exportação de um tenant | Seleção das linhas relacionadas | Pode selecionar objetos do schema |
| Relatórios entre tenants | Geralmente mais simples | Vários namespaces ou estrutura analítica |
| Quantidade de objetos | Menor para um modelo comum | Cresce com tenants e tamanho do modelo |
| Modelo de isolamento | Delimitação de linhas | Namespace e contexto de persistência |
| Compatibilidade com RLS | Especialmente relevante | Também pode usar; não são excludentes |
| Jobs em segundo plano | Delimitação correta de linhas | Contexto de schema correto |
| Complexidade operacional | Frequentemente menor | Frequentemente maior |

<a class="article-diagram" href="/articles/schema-per-tenant/decision-framework.svg"><img src="/articles/schema-per-tenant/decision-framework.svg" alt="Guia comparando onboarding, exportações, migrações, relatórios e responsabilidades de isolamento sem declarar uma estratégia vencedora." loading="lazy" width="900" height="1010" /></a>

*Avalie as operações que a equipe precisa executar com confiabilidade. Uma vantagem em uma coluna pode criar uma obrigação em outra.*

### Quando shared schema costuma fazer sentido

Prefira shared schema para um modelo comum, onboarding frequente, análises centralizadas e administração simples. Uma exportação ocasional pode justificar uma ferramenta de extração mais facilmente do que conjuntos de objetos duplicados.

### Quando schema-per-tenant costuma fazer sentido

Considere schema-per-tenant quando schemas separados facilitam exportações recorrentes, arquivamento ou manutenção de um tenant. Planeje provisionamento, acompanhamento de migrações e contexto fora do HTTP. Apenas retirar filtros dos repositórios dificilmente justifica o custo.

Ensaie alterar uma tabela para todos os tenants e exportar uma organização para um ambiente limpo. Compare coordenação e recuperação de falhas. Os limites dependem da carga, dos objetos, das migrações e das práticas operacionais, não de um número universal de tenants.

### Quando nenhuma das duas basta

Database-per-tenant permite maior separação operacional e ciclos de vida independentes. Bancos na mesma instância ainda compartilham infraestrutura. Avalie outra fronteira de implantação quando o requisito for independência de recursos ou recuperação.

## Então, qual abordagem escolher?

A pergunta útil é: **qual modelo de isolamento atende aos requisitos do negócio sem introduzir complexidade operacional injustificada?**

Schema-per-tenant faz sentido quando schemas separados facilitam operações de um tenant. Shared schema continua adequado para modelos consistentes e operações entre tenants mais simples. Ambos exigem autorização deliberada e testes de isolamento.

Qual operação — exportação, migração, relatórios ou recuperação — mais influenciou sua escolha na prática?
