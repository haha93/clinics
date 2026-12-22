# ADR 002: GraphQL with a schema-first shared contract

- Status: Accepted
- Date: 2026-12-19

## Context

The brief asks for a GraphQL API with NestJS, so the main question was not GraphQL versus REST but **how** to build it, and whether any part should be REST anyway. The web app's screens combine data in different shapes: an appointment list with patient and doctor codes, a booking screen with a doctor's free slots across many days, a staff list with roles from Keycloak. Errors must be specific enough for the UI to show field-level messages and business outcomes ("slot just taken").

## Decision

- **GraphQL for all client-facing operations**, served by NestJS with Apollo Server.
- **Schema first.** `packages/contracts/schema/schema.graphql` is the single source of truth. GraphQL Code Generator produces TypeScript types that both the API resolvers and the React app import. A change to the contract that breaks either side fails the typecheck.
- **Typed business errors.** Errors carry `extensions.code` from a fixed list (`SLOT_ALREADY_BOOKED`, `PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT`, `VALIDATION_FAILED` with `fieldErrors`, `FORBIDDEN`, ...), defined in `packages/contracts/src/errors.ts`. Unexpected errors are reduced to `INTERNAL_SERVER_ERROR` with no details.
- **Each operation documents its roles and errors** in the schema description, and the server enforces the roles (see [security](../security.md)).
- **Offset pagination** (`page`, `pageSize`, `pageInfo { totalItems, totalPages, ... }`) because staff want page numbers and totals on lists.
- The only non-GraphQL route is `GET /healthz`, for load balancers and probes.

## Alternatives

1. **REST with OpenAPI.** Mature, cacheable by URL, simple tooling.
2. **Code-first GraphQL** (TypeScript classes with decorators generate the schema).
3. **tRPC.** End-to-end types with no schema language, but TypeScript-only and outside the brief.

## Trade-offs

What we gain:

- **One contract for two teams' worth of code.** The web app was built against the schema with an in-browser mock (the schema run with a mock backend) before the API existed, then switched to the real API with no changes to the screens.
- **Screens ask for what they need** in one round trip, for example a doctor with their availability for the whole booking window.
- **The schema reads as documentation** for reviewers: types, roles, and the errors each mutation can return.
- Schema-first keeps the contract reviewable on its own, in a diff, independent of NestJS decorators.

What we give up:

- **No HTTP caching by URL.** Everything is `POST /graphql`. Apollo Client's normalized cache covers the browser side; at clinic scale server caching is not needed.
- **Query cost needs guarding.** A client can ask for deep or wide queries. Depth and cost limits and turning off introspection in production are future hardening work.
- **Errors arrive with HTTP 200.** Monitoring must read GraphQL error codes, not only status codes.
- Schema-first means keeping resolvers and the schema in step by hand; the generated types catch most mismatches at compile time, and the API tests catch the rest.

## Consequences

- Adding a feature starts with a schema change and `pnpm build:contracts`, then the resolver and the screen.
- If other systems need to integrate (for example a partner booking site), a small REST facade or GraphQL persisted queries can be added in front of the same services.
