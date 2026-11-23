Shared Schema or Schema-per-Tenant? Try asking how you would export one customer's data.

With shared schema, organisations share business tables, usually distinguished by tenant_id. Onboarding and common migrations are simpler, and cross-tenant reporting is often easier. Row-level isolation still needs enforcement: PostgreSQL RLS can apply policies in the database, alongside appropriate roles and trusted tenant context.

Now imagine a customer leaving your B2B SaaS. Their export may span customers, orders and invoices. You need the right rows, intact relationships, a consistent snapshot and deliberate handling of shared records.

Schema-per-tenant groups business objects into separate namespaces. A command such as pg_dump -n tenant_a can target that schema for a logical archive. Shared dependencies, roles and external files still need planning; a schema dump is neither a complete customer migration nor a disaster-recovery strategy.

That convenience has a cost: schema provisioning, more database objects, coordinated migrations and more involved reporting. Background jobs also need the correct tenant context.

Structural separation is not access control. A broadly privileged database role can still access other schemas. JWT signature validation, tenant membership, authorisation and database permissions remain essential. Shared infrastructure still means shared resources.

The Java 25 / Quarkus demonstration makes the context boundary concrete: shared users authenticate, a signed JWT carries the tenant claim, and Hibernate selects the customer schema. Its integration tests use real PostgreSQL and JWT validation to check that Jane cannot see a customer created by John. The fixed demo password and static schema setup are educational, not production authentication or automated provisioning.

Code and tests:
https://github.com/ErickMurakami/quarkus-schema-per-tenant

The accompanying article is prepared for the portfolio's next manual deployment. Its configured destination is:
https://erickmurakami.github.io/blog/shared-schema-vs-schema-per-tenant/

Which tenant lifecycle requirement has actually changed your architecture decision—and what operational cost did you accept for it?
