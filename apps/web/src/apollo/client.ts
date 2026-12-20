import { ApolloClient, ApolloLink, HttpLink, InMemoryCache } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { SchemaLink } from '@apollo/client/link/schema';
import { Observable } from 'rxjs';
import type { AuthSession } from '@/auth/auth';
import { config } from '@/lib/config';
import type { MockBackend } from '@/mocks/backend';

function cache() {
  return new InMemoryCache({
    typePolicies: {
      // Pages are fetched per argument set; keep them apart in the cache.
      Query: { fields: { patients: { merge: false }, appointments: { merge: false }, notifications: { merge: false }, staff: { merge: false } } },
      ClinicSettings: { keyFields: [] },
      Me: { keyFields: ['id'] },
      DayAvailability: { keyFields: false },
    },
  });
}

/** The real API, with the Keycloak access token on every request. */
export function createHttpClient(auth: AuthSession) {
  const authLink = new SetContextLink(async (prev) => {
    const token = await auth.getToken();
    return token ? { headers: { ...prev.headers, authorization: `Bearer ${token}` } } : {};
  });
  return new ApolloClient({
    link: ApolloLink.from([authLink, new HttpLink({ uri: config.graphqlUrl })]),
    cache: cache(),
  });
}

/** The in-memory mock, running the contract schema in the browser. */
export function createMockClient(backend: MockBackend) {
  const schemaLink = new SchemaLink({ schema: backend.schema });
  const delay = new ApolloLink(
    (operation, forward) =>
      new Observable((observer) => {
        const timer = setTimeout(() => forward(operation).subscribe(observer), backend.latencyMs);
        return () => clearTimeout(timer);
      }),
  );
  return new ApolloClient({
    link: backend.latencyMs > 0 ? ApolloLink.from([delay, schemaLink]) : schemaLink,
    cache: cache(),
  });
}
