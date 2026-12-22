# Architecture Decision Records

Each record follows the same shape: **Context → Decision → Alternatives → Trade-offs**, with the consequences we accept.

| # | Decision | Status |
|---|---|---|
| [001](001-modular-monolith.md) | One modular NestJS API plus a separate notification worker, not microservices | Accepted |
| [002](002-graphql-contract-first.md) | GraphQL with a schema-first contract shared by web and API, not REST | Accepted |
| [003](003-computed-availability-no-slots-table.md) | MongoDB model with availability computed from weekly schedules; no slots collection; unique partial index against double-booking | Accepted |
| [004](004-transactional-outbox-pubsub.md) | Transactional outbox and Google Cloud Pub/Sub with an idempotent consumer | Accepted |
| [005](005-keycloak-identity.md) | Keycloak for sign-in, with roles only in Keycloak | Accepted |

To add a decision, copy the newest record, give it the next number, and mark any record it replaces as "Superseded by NNN".
