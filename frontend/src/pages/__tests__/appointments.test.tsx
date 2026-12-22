import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, renderApp } from '@/test/render';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

const rowFor = (code: string) => screen.getByText(code).closest('tr')!;

describe('Appointments', () => {
  it('offers Reschedule and Cancel only on upcoming booked appointments', async () => {
    const { backend } = renderApp('/appointments?range=all');
    await screen.findByText('A000001');
    const cancelled = backend.state.appointments.find((a) => a.status === 'CANCELLED')!;
    const past = backend.state.appointments.find((a) => new Date(a.startTime) < NOW)!;
    expect(within(rowFor('A000001')).getByRole('button', { name: 'Cancel A000001' })).toBeInTheDocument();
    expect(within(rowFor(cancelled.appointmentCode)).queryByRole('button')).toBeNull();
    expect(within(rowFor(cancelled.appointmentCode)).getByText('Patient request')).toBeInTheDocument();
    expect(within(rowFor(past.appointmentCode)).getByText('Completed')).toBeInTheDocument();
    expect(within(rowFor(past.appointmentCode)).queryByRole('button')).toBeNull();
  });

  it('cancels with a reason after confirming', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/appointments');
    await user.click(await screen.findByRole('button', { name: 'Cancel A000001' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(within(dialog).getByRole('button', { name: 'Keep appointment' })).toHaveFocus();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Patient called');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel appointment' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    await waitFor(() => expect(within(rowFor('A000001')).getByText('Cancelled')).toBeInTheDocument());
    expect(backend.state.appointments[0]).toMatchObject({ status: 'CANCELLED', cancellationReason: 'Patient called' });
  });

  it('reschedules to another free slot with the same doctor', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/appointments');
    const before = backend.state.appointments[0]!.startTime;
    await user.click(await screen.findByRole('button', { name: 'Reschedule A000001' }));
    const dialog = await screen.findByRole('dialog');
    const afternoon = await within(dialog).findByRole('group', { name: 'Afternoon' });
    await user.click(within(afternoon).getAllByRole('button').at(-1)!);
    await user.click(within(dialog).getByRole('button', { name: /^Move to/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const moved = backend.state.appointments[0]!;
    expect(moved.startTime).not.toBe(before);
    expect(moved.rescheduleHistory).toHaveLength(1);
    await waitFor(() => expect(within(rowFor('A000001')).getByText('Rescheduled')).toBeInTheDocument());
  });

  it('filters by status', async () => {
    const user = userEvent.setup();
    renderApp('/appointments?range=all');
    await screen.findByText('A000001');
    await user.selectOptions(screen.getByLabelText('Status'), 'Cancelled');
    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2));
    expect(screen.getByText('Patient request')).toBeInTheDocument();
  });
});
