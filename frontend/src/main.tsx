import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { createHttpClient, createMockClient } from '@/apollo/client';
import { initAuth, mockRole } from '@/auth/auth';
import { config } from '@/lib/config';
import { App } from './App';
import './index.css';

async function start() {
  const root = createRoot(document.getElementById('root')!);
  try {
    // Keycloak must finish (and may redirect to its login page) before anything renders.
    const auth = await initAuth(root);
    const client = config.useMocks
      ? createMockClient((await import('@/mocks/backend')).createMockBackend({ role: mockRole(), latencyMs: 250 }))
      : createHttpClient(auth);
    root.render(
      <StrictMode>
        <BrowserRouter>
          <App client={client} auth={auth} />
        </BrowserRouter>
      </StrictMode>,
    );
  } catch (e) {
    console.error(e);
    root.render(
      <div style={{ padding: 32, fontFamily: 'system-ui' }}>
        <h1>Clinic Desk can’t reach the sign-in service</h1>
        <p>Check that Keycloak is running ({config.keycloakUrl}), then reload.</p>
      </div>,
    );
  }
}

void start();
