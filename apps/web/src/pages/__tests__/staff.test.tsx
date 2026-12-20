import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, renderApp } from '@/test/render';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

async function fillForm(user: ReturnType<typeof userEvent.setup>, email: string) {
  await user.type(await screen.findByLabelText('First name'), 'Kiran');
  await user.type(screen.getByLabelText('Last name'), 'Das');
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Mobile'), '98765 43210');
  await user.type(screen.getByLabelText('Designation'), 'Front Desk Executive');
  await user.type(screen.getByLabelText('Department'), 'Reception');
  await user.type(screen.getByLabelText('Date of joining'), '2026-12-01');
  await user.type(screen.getByLabelText('Experience (years)'), '2.5');
  await user.click(screen.getByRole('button', { name: 'Add staff' }));
}

describe('Staff', () => {
  it.each(['/admin/staff', '/admin/staff/new'])('keeps a receptionist out of %s', async (route) => {
    renderApp(route);
    expect(await screen.findByRole('heading', { name: 'Admins only' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Staff' })).toBeNull();
  });

  it('adds a person and shows the temporary password once', async () => {
    const user = userEvent.setup();
    const { backend, client } = renderApp('/admin/staff/new', { role: 'ADMIN' });
    await fillForm(user, 'Kiran@Clinic.example');
    expect(await screen.findByText('Kiran Das added · S0003')).toBeInTheDocument();
    expect(screen.getByText('mock-temporary-password')).toBeInTheDocument();
    expect(backend.state.staff.at(-1)).toMatchObject({ email: 'kiran@clinic.example', experienceYears: 2.5, role: 'RECEPTIONIST' });
    expect(JSON.stringify(client.cache.extract())).not.toContain('mock-temporary-password');

    await user.click(screen.getByRole('button', { name: 'Back to staff' }));
    expect(await screen.findByRole('row', { name: /S0003 Kiran Das/ })).toBeInTheDocument();
  });

  it('shows a used email on the email field', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/admin/staff/new', { role: 'ADMIN' });
    await fillForm(user, backend.state.staff[0]!.email);
    expect(await screen.findByText('Another login already uses this email address.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
  });

  it('changes a role and deactivates after confirming, but not for yourself', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/admin/staff', { role: 'ADMIN' });
    const receptionist = backend.state.staff.find((s) => s.role === 'RECEPTIONIST')!;
    const name = `${receptionist.firstName} ${receptionist.lastName}`;

    await user.click(await screen.findByRole('button', { name: `Make ${name} admin` }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Make admin' }));
    expect(await screen.findByRole('button', { name: `Make ${name} receptionist` })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: `Deactivate ${name}` }));
    expect(receptionist.active).toBe(true);
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(screen.getByRole('button', { name: `Reactivate ${name}` })).toBeInTheDocument());
    expect(receptionist).toMatchObject({ active: false, role: 'ADMIN' });

    expect(screen.getAllByRole('button', { name: /^(Deactivate|Reactivate)/ })).toHaveLength(1);
    expect(screen.getByText('You')).toBeInTheDocument();
  });
});
