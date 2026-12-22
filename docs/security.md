# Security Design

Keycloak is the identity provider. It owns logins, passwords and roles. The API trusts only tokens that Keycloak signed, and checks the caller's role on every GraphQL operation. Patient data never leaves MongoDB except through the authorized API.

## Roles

| Role | Can do |
|---|---|
| `RECEPTIONIST` | Register, list and search patients; view doctors and free slots; book, reschedule, cancel and list appointments |
| `ADMIN` | Everything a receptionist can, plus edit doctor schedules, mark doctor unavailability, view notifications, and manage staff |

Roles are Keycloak realm roles in the `clinic` realm. MongoDB stores no roles: the `staff` collection holds the HR profile and links to the Keycloak user by `authUserId` (the token's `sub`). There is one source of truth for "who may do what", and it cannot drift between two stores.

## Keycloak setup

Realm `clinic` (`infrastructure/keycloak/clinic-realm.json`):

| Client | Type | Used by | Allowed flows |
|---|---|---|---|
| `clinic-web` | Public (runs in the browser, so it cannot keep a secret) | React app | Authorization Code with PKCE (S256) only. Password grant is off. Exact redirect URIs and web origins. An audience mapper adds `clinic-api` to access tokens. |
| `clinic-staff-admin` | Confidential, service account only | API, to manage staff logins | Client credentials only. Its service account has just `realm-management: manage-users` in the `clinic` realm, so it cannot change realm settings, clients or roles. |
| `clinic-local-cli` | Public, password grant | Local scripts and manual testing | **Local only.** Not to be created in any shared or production realm. |

Realm settings: access tokens live 5 minutes, brute-force protection is on, and SSL is required for external requests. A new staff member gets a temporary password and must set their own at first sign-in.

## Sign-in flow

The React app never sees a password. It uses `keycloak-js` with `onLoad: 'login-required'` and PKCE.

```mermaid
sequenceDiagram
  autonumber
  actor U as Staff member
  participant W as React app
  participant K as Keycloak
  participant A as GraphQL API

  U->>W: open the app
  W->>K: redirect to /auth with client_id=clinic-web, code_challenge (S256), state, nonce
  K->>U: login page
  U->>K: username + password (first time: set a new password)
  K->>W: redirect back with an authorization code
  W->>K: exchange code + code_verifier for tokens
  K-->>W: access token (5 min, aud=clinic-api, realm roles), refresh token, ID token
  W->>A: GraphQL request with header Authorization Bearer (access token)
  A->>A: verify signature, issuer, audience, expiry, then check role and load active staff profile
  A-->>W: data, or UNAUTHENTICATED / FORBIDDEN
  Note over W,K: Before each request the app calls updateToken(30):<br/>if the token expires within 30 s it is refreshed silently.<br/>If refresh fails, the user is sent to log in again.
```

Tokens are held in memory by `keycloak-js`, not in `localStorage`, which limits what an injected script could steal. Logout ends the Keycloak session and returns to the app.

## Token validation (API)

`backend/api/src/auth/token-verifier.ts` uses the `jose` library:

| Check | How |
|---|---|
| Format | The header must be `Authorization: Bearer <token>`. Anything else is `UNAUTHENTICATED`. |
| Signature | Verified against Keycloak's JSON Web Key Set (`AUTH_JWKS_URI`). Keys are fetched once and cached; an unknown key ID (after Keycloak rotates its keys) triggers one refetch. |
| Algorithm | `RS256` only. This blocks `alg: none` and HMAC key-confusion attacks. |
| Issuer | Must equal `AUTH_ISSUER` (the `clinic` realm URL). |
| Audience | Must contain `AUTH_AUDIENCE` (`clinic-api`). A token minted for another client or service is refused. |
| Expiry | `exp` is required and must be in the future. `sub` is required. |
| Roles | Read from `realm_access.roles`, keeping only `RECEPTIONIST` and `ADMIN`. Any other role in the token is ignored. |

If Keycloak cannot be reached to fetch keys, the API answers with a server error rather than `UNAUTHENTICATED`, so an outage is not mistaken for a bad login. Validation is local to the API: there is no call to Keycloak per request, apart from the cached key fetch.

## Backend authorization

The frontend hides buttons a role cannot use, but that is only for convenience. The backend is the only enforcement point.

`AccessGuard` (`backend/api/src/auth/access.guard.ts`) is registered as a global guard, so it runs before **every** GraphQL query and mutation:

1. Verify the token (above). The result is cached per HTTP request, so a batched request is verified once.
2. Read the roles the resolver declared with `@AnyStaff()` or `@AdminOnly()`. **Deny by default:** a resolver without a declaration allows no roles, so a new operation added without thinking about access is refused, not exposed.
3. If none of the caller's roles is allowed, throw `FORBIDDEN`.
4. Load the caller's staff profile by `authUserId` with `active: true`. If there is none, throw `STAFF_PROFILE_NOT_FOUND`. This is how deactivation takes effect **immediately**, even though the person's token is still valid for up to 5 minutes.
5. Put the profile and roles on the request. Resolvers use them for audit fields (`createdBy`, `cancelledBy`, `updatedBy`).

The only route outside the guard is `GET /healthz`, which returns `{status: "ok"}` and nothing else.

Tests in `backend/api/test/access.test.ts` and `staff.test.ts` sign tokens with a test key and check that a missing token, a token signed with another key, a login with no staff profile and a login with neither role are refused; that receptionists are refused every admin-only operation; that a deactivated person is blocked while their token is still valid; and that unexpected errors hide their details. Expired and wrong-audience tokens are rejected by `jose` but have no test of their own yet.

### Staff management

ADMINs add staff, change their role, and deactivate or reactivate them. The API does this through the Keycloak Admin REST API using the `clinic-staff-admin` client's credentials, with its token cached until 30 seconds before it expires.

- **Creating** a person creates the Keycloak login with a random 12-byte temporary password (shown once to the admin, never stored by the API), assigns exactly one clinic role, then creates the profile. If the profile cannot be saved, the login is deleted.
- **Changing a role** replaces the person's clinic role in Keycloak. It reaches a signed-in person at their next token refresh, within 5 minutes.
- **Deactivating** sets the profile inactive (blocking the next request), then disables the Keycloak login and ends its sessions, so no new token can be issued.
- Admins **cannot change their own role or deactivate themselves** (`CANNOT_CHANGE_OWN_ACCESS`), so the clinic cannot lock out its last admin by accident.

## Input validation and error handling

- Every input is validated on the server, which is authoritative. The web app runs the same rules with zod for quick feedback. Field errors are returned as `VALIDATION_FAILED` with a list of `{field, code, message}`.
- Email is lowercased and phone numbers are normalized to E.164 before they are saved or compared.
- MongoDB queries are built from typed values, never from strings, and search terms are regex-escaped, so there is no query injection.
- Unexpected errors are logged with their stack trace on the server, and the client receives only "Something went wrong. Try again." with `INTERNAL_SERVER_ERROR`. Stack traces are never included in responses.
- CORS allows only `WEB_ORIGIN`.

## Secrets management

| Secret | Local | Production (proposed) |
|---|---|---|
| Keycloak admin password | `.env` | Secret Manager, used only for break-glass access |
| `KEYCLOAK_STAFF_CLIENT_SECRET` | `.env`, filled into the realm import | Secret Manager, mounted into the API |
| MongoDB credentials | None (local only, bound to 127.0.0.1) | Secret Manager: a separate Atlas user for the API and for the worker |
| Keycloak database password | None (H2 file) | Secret Manager, mounted into Keycloak |
| Demo user passwords | `.env` | No demo users in production |
| Pub/Sub, Secret Manager, Cloud SQL access | Emulator, no credentials | Workload identity (per-service accounts), **no key files** |

Locally, `pnpm setup:env` (`infrastructure/scripts/create-env.mjs`) writes `.env` from `.env.example` and fills every blank `*_PASSWORD` and `*_SECRET` with a random value. `.env` is git-ignored, and `.env.example` holds names only. Docker Compose refuses to start Keycloak if a secret is missing. All local services listen on `127.0.0.1` only.

In Google Cloud:

- Secrets live in **Secret Manager**, one secret per value, with versions. Cloud Run mounts them as environment variables or files; on GKE, the Secret Manager CSI driver or External Secrets Operator syncs them into Kubernetes Secrets.
- Each workload runs as its **own service account** with least privilege: the API may publish to `appointment-events` and read its own secrets; the worker may subscribe to `notification-worker` and read its own secrets. Neither can do the other's job.
- **Atlas users** are per service. The worker's user can write only `notifications`; the API's user can read `notifications` but not write it.
- Rotating a secret means adding a new version and restarting (or rolling) the service. Keycloak's signing keys rotate inside Keycloak; the API picks up new keys automatically through JWKS.
- Only `VITE_*` values reach the browser, and they are public by design (API URL, Keycloak URL, realm, public client ID).

## Data protection

- TLS everywhere outside the local machine: HTTPS at the load balancer and Keycloak, TLS to Atlas (over a private endpoint), Google APIs over TLS.
- Encryption at rest: Atlas and Cloud SQL encrypt storage by default; customer-managed keys (Cloud KMS) can be added if required.
- Events and logs carry codes and IDs, not names or contact details (see [event design](event-design.md#what-the-payload-leaves-out)).
