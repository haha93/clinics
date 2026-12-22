import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { demoSession, LocalSignInPage } from '@/auth/demo';

const fetchMock = vi.fn();
const answer = (status: number, body: object) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it.each([
  [/demo admin/i, 'ADMIN'],
  [/demo user/i, 'RECEPTIONIST'],
])('signs in with one click: %s', async (name, role) => {
  fetchMock.mockResolvedValue(answer(200, { access_token: 'token-1', expires_in: 300 }));
  const onSignedIn = vi.fn();
  render(<LocalSignInPage onSignedIn={onSignedIn} onKeycloak={() => {}} />);

  await userEvent.click(screen.getByRole('button', { name }));

  expect(fetchMock).toHaveBeenCalledWith(`/__demo-login/${role}`, { method: 'POST' });
  expect(onSignedIn).toHaveBeenCalledWith(role, expect.anything());
});

it('shows why a demo sign-in failed and lets you try again', async () => {
  fetchMock.mockResolvedValue(answer(502, { message: 'Can’t reach Keycloak.' }));
  const onSignedIn = vi.fn();
  render(<LocalSignInPage onSignedIn={onSignedIn} onKeycloak={() => {}} />);

  await userEvent.click(screen.getByRole('button', { name: /demo admin/i }));

  expect(await screen.findByRole('alert')).toHaveTextContent('Can’t reach Keycloak.');
  expect(screen.getByRole('button', { name: /demo admin/i })).toBeEnabled();
  expect(onSignedIn).not.toHaveBeenCalled();
});

it('shares one sign-in between parallel requests and renews before the token expires', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  fetchMock.mockImplementation(async () => answer(200, { access_token: `token-${fetchMock.mock.calls.length}`, expires_in: 300 }));
  const session = demoSession('ADMIN');

  expect(await Promise.all([session.getToken(), session.getToken()])).toEqual(['token-1', 'token-1']);
  vi.setSystemTime(Date.now() + 200_000);
  expect(await session.getToken()).toBe('token-1');
  vi.setSystemTime(Date.now() + 80_000);
  expect(await session.getToken()).toBe('token-2');
});
