/** Browser settings. Vite only exposes VITE_ names, read from the repo root .env. */
export const config = {
  graphqlUrl: import.meta.env.VITE_GRAPHQL_URL ?? 'http://localhost:4000/graphql',
  keycloakUrl: import.meta.env.VITE_KEYCLOAK_URL ?? 'http://localhost:8081',
  keycloakRealm: import.meta.env.VITE_KEYCLOAK_REALM ?? 'clinic',
  keycloakClientId: import.meta.env.VITE_KEYCLOAK_CLIENT_ID ?? 'clinic-web',
  /** true: no API or Keycloak; GraphQL runs in the browser against the contract schema. */
  useMocks: import.meta.env.VITE_USE_MOCKS === 'true',
};
