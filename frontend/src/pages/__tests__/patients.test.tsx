import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, renderApp } from '@/test/render';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

describe('Patients', () => {
  it('lists patients a page at a time', async () => {
    const user = userEvent.setup();
    renderApp('/patients');
    expect(await screen.findByText('Showing 1–10 of 23 patients')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(11);
    await user.click(screen.getByRole('button', { name: 'Next ›' }));
    expect(await screen.findByText('Showing 11–20 of 23 patients')).toBeInTheDocument();
  });

  it('searches first and last names, case-insensitive', async () => {
    const user = userEvent.setup();
    renderApp('/patients');
    await screen.findByText('Showing 1–10 of 23 patients');
    await user.type(screen.getByRole('searchbox', { name: 'Search patients' }), 'RAO');
    expect(await screen.findByText('2 patients match “RAO”.')).toBeInTheDocument();
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[1]?.textContent)).toEqual(['Ananya Rao', 'Meghna Rao']);
  });
});

describe('Register patient', () => {
  it('checks every field before sending', async () => {
    const user = userEvent.setup();
    renderApp('/patients/new');
    await user.click(await screen.findByRole('button', { name: 'Register patient' }));
    expect(await screen.findByText('First name is required.')).toBeInTheDocument();
    expect(screen.getByText('Date of birth is required.')).toBeInTheDocument();
    expect(screen.getByLabelText('Mobile')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a duplicate mobile number on the mobile field, with a link to that patient', async () => {
    const user = userEvent.setup();
    renderApp('/patients/new');
    await user.type(await screen.findByLabelText('First name'), 'Asha');
    await user.type(screen.getByLabelText('Last name'), 'Menon');
    await user.type(screen.getByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Email'), 'asha.menon@example.com');
    await user.type(screen.getByLabelText('Mobile'), '98765 43210');
    await user.click(screen.getByRole('button', { name: 'Register patient' }));
    expect(await screen.findByText(/This mobile number is already registered \(P000101\)/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open patient' })).toHaveAttribute('href', '/patients?q=P000101');
  });

  it('keeps both errors when the email and the mobile are already registered', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/patients/new');
    const taken = backend.state.patients[0]!;
    await user.type(await screen.findByLabelText('First name'), 'Asha');
    await user.type(screen.getByLabelText('Last name'), 'Menon');
    await user.type(screen.getByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Email'), taken.email);
    await user.type(screen.getByLabelText('Mobile'), taken.phone);
    await user.click(screen.getByRole('button', { name: 'Register patient' }));
    expect(await screen.findByText(/This mobile number is already registered/)).toBeInTheDocument();
    expect(screen.getByText(/This email is already registered/)).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveFocus();
  });

  it('registers a patient and shows the new code', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/patients/new');
    await user.type(await screen.findByLabelText('First name'), 'Asha');
    await user.type(screen.getByLabelText('Last name'), 'Menon');
    await user.type(screen.getByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Email'), 'Asha.Menon@Example.com');
    await user.type(screen.getByLabelText('Mobile'), '91234 00000');
    await user.click(screen.getByRole('button', { name: 'Register patient' }));
    expect(await screen.findByText('Patient registered · P000124')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('First name')).toHaveValue(''));
    expect(backend.state.patients.at(-1)).toMatchObject({ email: 'asha.menon@example.com', phone: '+919123400000' });
  });

  it('shows the new patient in a list that was already open before', async () => {
    const user = userEvent.setup();
    renderApp('/patients');
    await screen.findByText('Showing 1–10 of 23 patients');
    await user.click(screen.getAllByRole('link', { name: 'Register patient' })[0]!);
    await user.type(await screen.findByLabelText('First name'), 'Asha');
    await user.type(screen.getByLabelText('Last name'), 'Menon');
    await user.type(screen.getByLabelText('Date of birth'), '1990-05-01');
    await user.type(screen.getByLabelText('Email'), 'asha.menon@example.com');
    await user.type(screen.getByLabelText('Mobile'), '91234 00000');
    await user.click(screen.getByRole('button', { name: 'Register patient' }));
    await screen.findByText('Patient registered · P000124');
    await user.click(screen.getByRole('link', { name: 'Patients' }));
    expect(await screen.findByText('Showing 1–10 of 24 patients')).toBeInTheDocument();
  });
});
