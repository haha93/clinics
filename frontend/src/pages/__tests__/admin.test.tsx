import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, renderApp } from '@/test/render';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

describe('Roles', () => {
  it('hides admin screens from a receptionist', async () => {
    renderApp('/admin/schedules');
    expect(await screen.findByRole('heading', { name: 'Admins only' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Doctor schedules/ })).toBeNull();
  });

  it('shows the admin menu to an admin', async () => {
    renderApp('/appointments', { role: 'ADMIN' });
    expect(await screen.findByRole('link', { name: /Doctor schedules/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Notifications/ })).toBeInTheDocument();
  });
});

describe('Doctor schedules', () => {
  it('blocks saving when two blocks on the same day overlap', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/admin/schedules', { role: 'ADMIN' });
    await screen.findByRole('heading', { name: /Weekly hours · Dr. Arjun Menon/ });
    await user.selectOptions(screen.getByLabelText('Wednesday block 2 start'), '12:30');
    expect(await screen.findByText(/12:30 – 18:00 overlaps 10:00 – 13:00/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save hours' })).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Wednesday block 2 start'), '14:00');
    await user.click(screen.getByRole('button', { name: 'Save hours' }));
    await waitFor(() =>
      expect(backend.state.doctors.find((d) => d.doctorCode === 'D202')!.weeklySchedule).toContainEqual({ day: 'WED', start: '14:00', end: '18:00' }),
    );
  });

  it('previews and cancels the appointments inside new time off', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/admin/schedules', { role: 'ADMIN' });
    await screen.findByRole('heading', { name: /Weekly hours · Dr. Arjun Menon/ });
    const booked = backend.state.appointments.find((a) => a.doctorCode === 'D202' && a.status === 'BOOKED' && new Date(a.startTime) > NOW)!;
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date(booked.startTime));

    await user.type(screen.getByLabelText('Date'), date);
    expect(await screen.findByText(/1 booked appointment in this time will be cancelled/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Reason'), 'Medical conference');
    // Typing the reason must not make the warning disappear, even for a moment.
    expect(screen.getByRole('button', { name: 'Mark unavailable and cancel 1' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'Mark unavailable and cancel 1' }));

    const list = await screen.findByRole('cell', { name: 'Medical conference' });
    expect(within(list.closest('tr')!).getByText('Whole day')).toBeInTheDocument();
    expect(backend.state.appointments.find((a) => a.id === booked.id)).toMatchObject({
      status: 'CANCELLED',
      cancellationReason: 'Doctor unavailable',
    });
  });
});

describe('Notifications', () => {
  it('lists one record per event, newest first, filtered by type', async () => {
    const user = userEvent.setup();
    renderApp('/admin/notifications', { role: 'ADMIN' });
    expect(await screen.findByText(/Showing 1–7 of 7 notifications/)).toBeInTheDocument();
    expect(screen.getAllByRole('row')[1]).toHaveTextContent('Cancelled');
    await user.click(screen.getByRole('button', { name: 'Booked' }));
    await waitFor(() => expect(screen.getByText(/Showing 1–6 of 6 notifications/)).toBeInTheDocument());
  });
});
