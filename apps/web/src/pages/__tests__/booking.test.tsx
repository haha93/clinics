import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOW, renderApp } from '@/test/render';

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
afterEach(() => vi.useRealTimers());

async function pickPatient(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.type(await screen.findByRole('searchbox', { name: 'Search patient' }), name);
  await user.click(await screen.findByRole('button', { name: new RegExp(name) }));
}

describe('Book appointment', () => {
  it('shows one date cell per day the API returns and books a free slot', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/appointments/book');
    await pickPatient(user, 'Zoya');
    await user.selectOptions(screen.getByLabelText('2. Doctor'), 'Dr. Rohan Shah · Dermatology');

    const strip = await screen.findByRole('group', { name: 'Date' });
    // Today plus the 15-day window: 19 Dec 2026 to 3 Jan 2027.
    expect(within(strip).getAllByRole('button')).toHaveLength(16);
    // Dr. Shah works Tue and Thu only, so Saturday the 19th has no slots.
    expect(within(strip).getByRole('button', { name: /SAT 19 Dec/ })).toBeDisabled();
    // The first day with a free slot is picked for you: Tue 22 Dec.
    expect(within(strip).getByRole('button', { name: /TUE 22 Dec/ })).toHaveAttribute('aria-pressed', 'true');

    await user.click(screen.getByRole('button', { name: '15:00' }));
    expect(screen.getByText('Tue, 22 Dec 2026, 03:00 PM IST')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));

    expect(await screen.findByRole('heading', { name: 'Appointments' })).toBeInTheDocument();
    const booked = backend.state.appointments.find((a) => a.patientName === 'Zoya Khan');
    expect(booked).toMatchObject({ status: 'BOOKED', startTime: '2026-12-22T09:30:00.000Z', doctorCode: 'D204' });
  });

  it('starts with the patient chosen when opened from the patient list', async () => {
    const { backend } = renderApp('/patients');
    const user = userEvent.setup();
    const zoya = backend.state.patients.find((p) => p.firstName === 'Zoya')!;
    await user.type(await screen.findByRole('searchbox', { name: 'Search patients' }), 'Zoya');
    await user.click(await screen.findByRole('link', { name: 'Book for Zoya Khan' }));
    expect(await screen.findByText(`· ${zoya.patientCode}`)).toBeInTheDocument();
  });

  it('explains when the patient already has an upcoming visit with that doctor', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/appointments/book');
    const existing = backend.state.appointments.find((a) => a.patientName === 'Ananya Rao' && a.status === 'BOOKED')!;
    await pickPatient(user, 'Ananya');
    await user.selectOptions(screen.getByLabelText('2. Doctor'), 'Dr. Meera Iyer · Cardiology');
    const strip = await screen.findByRole('group', { name: 'Date' });
    const times = await screen.findAllByRole('button', { name: /^\d\d:\d\d$/ });
    await user.click(times[0]!);
    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ananya already has an upcoming visit with Dr. Meera Iyer');
    expect(alert).toHaveTextContent(existing.appointmentCode);
    expect(within(alert).getByRole('link', { name: 'Reschedule that one' })).toHaveAttribute(
      'href',
      `/appointments?reschedule=${existing.id}`,
    );
    expect(strip).toBeInTheDocument();
  });

  it('refreshes the times when someone else takes the slot first', async () => {
    const user = userEvent.setup();
    const { backend } = renderApp('/appointments/book');
    await pickPatient(user, 'Zoya');
    await user.selectOptions(screen.getByLabelText('2. Doctor'), 'Dr. Rohan Shah · Dermatology');
    await user.click(await screen.findByRole('button', { name: '14:00' }));

    // Another receptionist books the same slot.
    const other = backend.state.patients.find((p) => p.firstName === 'Harish')!;
    const doctor = backend.state.doctors.find((d) => d.doctorCode === 'D204')!;
    backend.state.appointments.push({
      ...backend.state.appointments[0]!,
      id: 'other',
      appointmentCode: 'A999999',
      patientId: other.id,
      doctorId: doctor.id,
      startTime: '2026-12-22T08:30:00.000Z',
      status: 'BOOKED',
    });

    await user.click(screen.getByRole('button', { name: 'Confirm booking' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That time was just taken');
    await waitFor(() => expect(screen.queryByRole('button', { name: '14:00' })).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Confirm booking' })).toBeDisabled();
  });
});
