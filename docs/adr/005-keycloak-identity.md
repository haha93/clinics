# ADR 005: Keycloak for authentication, with roles only in Keycloak

- Status: Accepted
- Date: 2026-12-19 (staff management added 2026-12-20)

## Context

The brief requires authentication and role-based access (RECEPTIONIST and ADMIN) enforced in the backend, and leaves the authentication tool to us. The app holds patient data, so login security matters: password storage, brute-force protection, password resets and, later, MFA. Admins need to add staff and change their roles. The system must run fully on a laptop for reviewers, and on Google Cloud later.

## Decision

- **Keycloak** (realm `clinic`) is the identity provider. The web app signs in with **OpenID Connect, Authorization Code + PKCE**, as a public client. The API validates Keycloak-signed JWT access tokens locally against the realm's JWKS: RS256 only, issuer, audience `clinic-api`, expiry.
- **Roles live only in Keycloak**, as realm roles, and reach the API in the token. MongoDB's `staff` collection holds the HR profile (name, contact, designation, department, joining date, experience, `active`) linked by `authUserId` = token `sub`, and **has no role field**.
- Every request also requires an **active staff profile**, so deactivation takes effect immediately, before the token expires.
- Staff management in the app goes through the **Keycloak Admin API** with a dedicated confidential client (`clinic-staff-admin`) limited to `manage-users` in the realm.

## Alternatives

1. **Build our own auth**: a `users` collection with bcrypt password hashes and API-issued JWTs.
2. **Google Identity Platform / Firebase Auth**: managed by Google.
3. **Auth0 or Okta**: managed SaaS identity.
4. **Roles stored in MongoDB** next to the staff profile, with Keycloak (or any IdP) only for passwords.

## Trade-offs

Why Keycloak:

- Mature, open-source, standards-based (OIDC), with password policies, brute-force protection, forced password change, MFA, sessions and an admin console out of the box. None of that is security code we have to write.
- Runs in Docker Compose with an imported realm, so reviewers get a working login with no cloud account and no cost. The same realm file configures production.
- Avoids lock-in: the API only knows OIDC and JWKS, so moving to another provider changes configuration, not code.

What it costs:

- **We operate it.** In production Keycloak needs a database (Cloud SQL Postgres), upgrades, backups and monitoring. A managed provider (Identity Platform, Auth0) removes that work but adds per-user cost and vendor coupling, and needs internet access and accounts to run the demo.
- It is a heavy container (slow start, ~500 MB memory) for a small app.
- Two stores for one person (Keycloak login and Mongo profile) must be kept consistent. The API creates the login first and deletes it if the profile insert fails, and orders activate/deactivate steps so a partial failure always leaves the person blocked.

Why roles only in Keycloak (not alternative 4):

- **One source of truth.** A role cannot say ADMIN in one store and RECEPTIONIST in the other.
- The role travels in a signed token, so the API needs no lookup to authorize.
- The cost: a role change reaches a signed-in user only at their next token refresh (access tokens last 5 minutes), and the staff list asks Keycloak for each person's role. For urgent removal, deactivation (checked against MongoDB on every request) is immediate.

Why not build our own:

- Password storage, reset flows, lockout and MFA are easy to get subtly wrong and are not what this challenge is about.

## Consequences

- The API needs `AUTH_ISSUER`, `AUTH_JWKS_URI`, `AUTH_AUDIENCE` and the staff client credentials; tests use a fake Keycloak and a locally signed key.
- A future DOCTOR role is a new realm role plus `doctors.authUserId`, already in the data model.
- Production hardening: MFA for admins, a password policy, exact redirect URIs, and removing the local password-grant client.
