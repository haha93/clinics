import type { Role } from '@clinic/contracts';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { createMockClient } from '@/apollo/client';
import type { AuthSession } from '@/auth/auth';
import { createMockBackend } from '@/mocks/backend';
import { App } from '@/App';

/** Saturday 19 Dec 2026, 11:30 AM in the clinic (IST). Tests fake only Date, so timers stay real. */
export const NOW = new Date('2026-12-19T06:00:00.000Z');

export function renderApp(route: string, { role = 'RECEPTIONIST' as Role } = {}) {
  const backend = createMockBackend({ role });
  const client = createMockClient(backend);
  const auth: AuthSession = { getToken: async () => undefined, logout: () => {}, mock: { role, setRole: () => {} } };
  const utils = render(
    <MemoryRouter initialEntries={[route]}>
      <App client={client} auth={auth} />
    </MemoryRouter>,
  );
  return { ...utils, backend, client };
}
