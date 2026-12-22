---
title: "Shared Schema vs. Schema-per-Tenant: Choosing the Right Multitenancy Strategy"
description: "A practical comparison of tenant isolation, logical exports and migration costs, grounded in a Java and Quarkus implementation."
date: 2026-11-23
category: "Database architecture"
draft: false
localOnly: false
socialImage: "/articles/schema-per-tenant/social-card-en.png"
socialImageAlt: "Article card: Shared Schema vs. Schema-per-Tenant: Choosing the Right Multitenancy Strategy. Shared rows with a tenant_id compared with one schema for each tenant."
---

[Leia em português](/pt/blog/shared-schema-vs-schema-per-tenant/).

## The multitenancy problem

Imagine a B2B SaaS application serving 50 organisations through the same backend. Each owns customers, orders and invoices. A successful login identifies a user; it does not guarantee that subsequent database operations stay within that organisation's records.

How should tenant data be organised, where should isolation be enforced, and how will it be migrated, exported or archived? These choices affect support procedures as much as repository code.

**Shared schema** puts tenants in common tables; **schema-per-tenant** gives each a separate namespace of business tables. The second can simplify tenant-specific lifecycle operations, but that benefit must justify the additional coordination.

I built the [Quarkus example](https://github.com/ErickMurakami/quarkus-schema-per-tenant) to explore how tenant isolation changes when Hibernate selects a PostgreSQL schema instead of relying on tenant predicates in repository queries. It implements customer access using schema-per-tenant. Orders, invoices and export workflows below are architectural examples, not demo features.

## Shared Schema: one model, shared tables

A conceptual shared-schema database contains:

```text
public
├── customers
├── orders
└── invoices
```

Each business table carries a discriminator such as `tenant_id`. A tenant-scoped query might be:

```sql
SELECT id, name
FROM customers
WHERE tenant_id = :tenantId;
```

Onboarding usually creates tenant metadata without new business tables. One set of migrations updates the common model, with fewer tables, indexes and sequences to administer. Authorised cross-tenant reports can aggregate shared tables directly: useful when many organisations use the same product.

Isolation must cover reads, writes, joins, bulk operations and administrative tools. With application-only scoping, an omitted filter can expose another tenant's records. Relationships also need protection: an order must not reference another tenant's customer. Tenant-aware constraints and access checks should support the model.

PostgreSQL [Row Level Security](https://www.postgresql.org/docs/17/ddl-rowsecurity.html) can enforce row access in the database. Correct policies can provide tenant restrictions without an explicit `tenant_id` predicate in every application query. Policies, trusted session context and role privileges must work together; superusers and `BYPASSRLS` roles bypass RLS, and owners normally do too. The Quarkus demo does not implement RLS.

Tenant extraction must identify related rows across tables. Shared indexes and resources also need workload planning: a busy tenant can affect others. Query limits, indexing and capacity management matter under either model.

<a class="article-diagram" href="/articles/schema-per-tenant/architecture-comparison.svg"><img src="/articles/schema-per-tenant/architecture-comparison.svg" alt="Shared customers rows distinguished by tenant_id compared with separate tenant_a and tenant_b customer tables." loading="lazy" width="900" height="690" /></a>

*The same ownership boundary is represented in rows on the left and separate table namespaces on the right. Neither drawing represents separate physical infrastructure.*

## Schema-per-Tenant: separate namespaces

With schema-per-tenant, each organisation gets its own business tables:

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

**Orders and invoices are conceptual here.** The actual demo has only shared `app_users` and the two tenant `customers` tables.

Separate namespaces make data ownership visible. Each tenant has its own tables and indexes, while the ORM reuses entities and queries with a selected tenant context. This grouping helps target inspection, logical exports and archival.

These tables need managing too: onboarding requires objects and permissions, and model changes must reach every tenant schema.

Consider a hypothetical migration across 200 tenant schemas: 199 succeed and one fails. Tenants temporarily run different schema versions. The team must track progress, diagnose the failure and retry safely, while keeping the application compatible during the partial rollout. An operation for one customer may become simpler; a change affecting all customers requires more coordination.

Object counts grow with tenants and model size. Cross-tenant reporting may need multiple-schema queries or an analytical pipeline. Queues and scheduled jobs must carry validated tenant identity and establish their own persistence context; the demo does not implement these workflows.

**Schema-per-tenant provides logical and structural isolation, not physical isolation.** Compute, memory, storage and failure domains remain shared. Separate indexes help target maintenance, but guarantee neither faster queries nor freedom from resource contention.

## A practical test: exporting one tenant's data

A customer moving to another platform requests a complete logical export of its business data. How difficult would it be to export only that customer's data?

### Exporting from shared tables

Suppose `customers`, `orders` and `invoices` contain several tenants' records. Exporting one organisation requires selecting its rows across all relevant tables and preserving relationships, including invoice lines, attachments and historical references.

Start by identifying tenant-owned tables, relationships and shared data. An incomplete join must not include another tenant. Decide how shared records, such as currencies or product catalogues, belong in the result.

Use a consistent snapshot and a documented cut-off: reading customers now and orders later can yield missing parents or inconsistent totals during concurrent writes. A portable export may also need identifier conversion and field documentation.

PostgreSQL's schema-based dump selection cannot select one tenant's rows from shared tables. Dumping `public` selects shared objects. A custom extraction procedure or carefully scoped `COPY` queries can work, but must encode the tenant boundary.

### Exporting a tenant schema

If tenant-owned tables live in `tenant_a`, their namespace already groups many of the required objects. A concrete command using the demo's database and role names is:

```bash
pg_dump \
  -U quarkus \
  -d multitenant \
  -n tenant_a \
  -Fc \
  -f tenant_a.dump
```

`-n tenant_a` selects objects in that schema, `-Fc` chooses a custom archive, and `-f` names the output. Connection and authentication must suit the environment. This command illustrates PostgreSQL tooling; the demo does not expose an export endpoint.

The archive may depend on external schemas and shared `public` data. Cluster roles are excluded; ownership and grants may require destination roles. Files, object storage and third-party state need separate handling. The [pg_dump documentation](https://www.postgresql.org/docs/17/app-pgdump.html) details these selection limits.

<a class="article-diagram" href="/articles/schema-per-tenant/tenant-data-export.svg"><img src="/articles/schema-per-tenant/tenant-data-export.svg" alt="Shared-schema extraction requires selecting tenant rows and preserving relationships; a separate schema can be selected with pg_dump." loading="lazy" width="900" height="760" /></a>

*Schema organisation changes the selection step. Both exports still need a defined scope, dependency handling and destination validation.*

### Define success at the destination

Success means reconstructing the agreed business records and relationships at the destination. Decide whether the contract is an application-compatible PostgreSQL archive or a portable exchange package.

Reconcile expected records, verify relationships and rehearse the import in a disposable destination. Coordinate writes for a final cut-over and verify the completeness of external assets.

Schema selection simplifies grouping, not the whole migration. `pg_restore` is not a universal one-command tenant move, and a logical export does not replace disaster recovery: recovery objectives, infrastructure and restore rehearsals remain separate concerns.

## Isolation and security: four different questions

Easier exports do not imply stronger access control. **Logical isolation** keeps operations within the correct tenant's data. **Structural isolation** separates object namespaces. **Access control** determines permitted operations. **Physical isolation** separates infrastructure.

Shared schema can enforce row-level isolation with RLS. Separate schemas still allow cross-schema access when the database role has sufficient privileges, as the [PostgreSQL schema model](https://www.postgresql.org/docs/17/ddl-schemas.html) explains. Context selection and access control are distinct.

Validate JWT signatures and relevant token constraints, then authorise the user for the selected organisation. An authentic token does not independently establish current membership or permission for every operation.

Privileged support and reporting need deliberate authorisation, auditing and restricted credentials. Tenant context must remain correct across connection reuse and background work.

The recurring questions are:

- **Shared Schema:** is this operation restricted to the correct tenant's rows?
- **Schema-per-Tenant:** is this operation executing within the correct tenant context?

Neither strategy eliminates isolation bugs. They locate important responsibilities in different places.

## How the Quarkus demonstration works

To explore this, I used Java 25, Quarkus, Hibernate ORM, PostgreSQL, Flyway and SmallRye JWT, with JUnit, REST Assured and Testcontainers for testing. The [POM](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/pom.xml) lists the dependencies.

```text
POST /auth/login
        ↓
public.app_users
        ↓
Signed JWT containing tenant claim
        ↓
GET /customers (Bearer token)
        ↓
JWT validation → SecurityIdentity
        ↓
JwtTenantResolver → Hibernate ORM
        ↓
Selected PostgreSQL tenant schema
```

Anonymous login resolves to `public`, where [User.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/model/User.java) maps `app_users`. [AuthService.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/service/AuthService.java) looks up the email, checks the fixed demo password `password` and signs a JWT containing subject, email, group `user` and the stored `tenant_schema` as its `tenant` claim.

The request-scoped [JwtTenantResolver.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/tenancy/JwtTenantResolver.java) requires an authenticated JWT principal and checks `tenant` against `public`, `tenant_a`, `tenant_b`. Invalid contexts or unsupported claims are forbidden. This validates supported names, not current tenant membership.

<a class="article-diagram" href="/articles/schema-per-tenant/tenant-routing.svg"><img src="/articles/schema-per-tenant/tenant-routing.svg" alt="An authenticated HTTP request passes through JWT validation, tenant resolution and Hibernate ORM to one selected tenant schema." loading="lazy" width="900" height="840" /></a>

*Each customer request resolves one tenant schema. The resolver consumes an authenticated identity; it does not itself verify the JWT signature.*

[application.properties](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/resources/application.properties) enables Hibernate `SCHEMA` multitenancy, configures JWT verification and runs Flyway at startup. [Customer.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/model/Customer.java) maps the unqualified table `customers`. Consequently, [CustomerRepository.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/java/dev/erick/multitenancy/repository/CustomerRepository.java) can execute:

```java
em.createQuery(
    "SELECT c FROM Customer c ORDER BY c.id",
    Customer.class
).getResultList();
```

There is no repository `tenant_id` predicate. Correctness depends on authenticated tenant resolution and Hibernate's selected persistence context. The [initial migration](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/main/resources/db/migration/V1__initial_schema.sql) explicitly creates and seeds both schemas; it does not implement automatic provisioning or arbitrary per-tenant migration orchestration. All schemas use one datasource, not distinct tenant credentials.

### What the integration tests establish

[TenantIsolationIT.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/test/java/dev/erick/multitenancy/integration/TenantIsolationIT.java) authenticates John into `tenant_a` and Jane into `tenant_b`. Both call the same `/customers` endpoints. It checks their seeded records, then creates a uniquely named customer using John's token. John's subsequent list includes it; Jane's does not. An unauthenticated customer read returns 401.

[IntegrationTestResource.java](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/src/test/java/dev/erick/multitenancy/integration/IntegrationTestResource.java) starts PostgreSQL 17 through Testcontainers or uses a supplied test database, generating temporary RSA keys unless both paths are supplied. The [CI workflow](https://github.com/ErickMurakami/quarkus-schema-per-tenant/blob/773e75e24f7ec47df1ff93ba7a60b271585fc5c0/.github/workflows/ci.yml) runs `mvn -B -ntp verify` with PostgreSQL 17 and Temurin 25. The suite exercises HTTP, JWT signing and validation, Flyway and persistence together.

These endpoint tests demonstrate the implemented isolation path, not every possible failure. Revoked membership, privileged SQL and background jobs need their own controls. The fixed password is unsuitable for production authentication; this is an educational example.

## An architectural decision framework

| Decision factor | Shared Schema | Schema-per-Tenant |
| --- | --- | --- |
| Tenant onboarding | Usually metadata creation | Schema and object provisioning |
| Database migrations | Centralised shared tables | Coordination across tenant schemas |
| Data organisation | Shared tables with tenant ownership | Separate tenant namespaces |
| Tenant-specific export | Select related tenant rows | Can select schema objects |
| Cross-tenant reporting | Usually simpler | Multiple namespaces or analytics pipeline |
| Database object count | Lower for a common model | Grows with tenants and model size |
| Isolation model | Row scoping | Namespace and persistence context |
| RLS compatibility | Particularly relevant | Can also be used; not mutually exclusive |
| Background jobs | Correct row scope | Correct schema context |
| Operational complexity | Often lower | Often higher |

<a class="article-diagram" href="/articles/schema-per-tenant/decision-framework.svg"><img src="/articles/schema-per-tenant/decision-framework.svg" alt="Decision guide comparing onboarding, exports, migrations, reporting and isolation responsibilities without ranking an overall winner." loading="lazy" width="900" height="1010" /></a>

*Evaluate the operations the team must perform reliably. An advantage in one column can create an obligation elsewhere.*

### When shared schema tends to fit

Prefer shared schema for a common model, frequent onboarding, centralised analytics and simpler administration. An occasional export may justify a maintained extraction tool more readily than duplicated object sets.

### When schema-per-tenant tends to fit

Consider schema-per-tenant when separate schemas make regular exports, archiving or tenant maintenance easier. Budget for provisioning, migration tracking and tenant context outside HTTP. Removing repository predicates alone rarely justifies the cost.

Rehearse changing a table for every tenant and exporting one tenant into a clean environment. Compare coordination and failure recovery. Limits depend on workload, object counts, migration frequency and operating practices, not a universal tenant-count threshold.

### When neither is enough

Database-per-tenant offers stronger operational separation and independent database lifecycles. Databases on one instance still share infrastructure. Evaluate a separate deployment boundary when independent resources or recovery are required.

## So, which approach should you choose?

The useful question is: **which isolation model supports the business requirements without introducing unjustified operational complexity?**

Schema-per-tenant makes sense when separate schemas simplify tenant-specific operations. Shared schema works well for consistent models and simpler cross-tenant operations. Both need deliberate authorisation and isolation testing.

Which tenant operation—export, migration, reporting or recovery—has most influenced your choice in practice?
