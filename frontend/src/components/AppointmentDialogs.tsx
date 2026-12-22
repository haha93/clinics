import { useMutation, useQuery } from '@apollo/client/react';
import type { Appointment } from '@clinic/contracts';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useSession } from '@/auth/session';
import { DateStrip, SlotChips } from '@/components/SlotPicker';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AVAILABILITY_QUERY, CANCEL_APPOINTMENT, RESCHEDULE_APPOINTMENT } from '@/graphql/operations';
import { formatDate, formatLocalDateLong, formatStamp, formatTime12 } from '@/lib/dates';
import { clinicError, errorMessage } from '@/lib/errors';

type Props = { appointment: Appointment | null; onClose: () => void };

// Other pages load fresh data when they open.
const REFRESH = ['Appointments'];

export function CancelAppointmentDialog({ appointment, onClose }: Props) {
  const { clinic } = useSession();
  const [reason, setReason] = useState('');
  const [cancel, { loading }] = useMutation(CANCEL_APPOINTMENT, { refetchQueries: REFRESH });

  useEffect(() => setReason(''), [appointment?.id]);

  const submit = async () => {
    if (!appointment) return;
    try {
      await cancel({ variables: { input: { appointmentId: appointment.id, reason: reason.trim() || null } } });
      toast.success(`Cancelled ${appointment.appointmentCode}. The slot is free again.`);
      onClose();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  return (
    <AlertDialog open={!!appointment} onOpenChange={(open) => !open && onClose()}>
      {appointment && (
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel appointment {appointment.appointmentCode}?</AlertDialogTitle>
            <AlertDialogDescription>
              {appointment.patientName} with {appointment.doctorName} on {formatDate(appointment.startTime, clinic.timeZone)} at{' '}
              {formatTime12(appointment.startTime, clinic.timeZone)}. The slot is freed straight away and a cancellation notice is
              recorded.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="cancel-reason">
              Reason <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="cancel-reason"
              maxLength={200}
              placeholder="e.g. Patient called to cancel"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            {/* Focus starts here, so Enter never cancels by accident. */}
            <AlertDialogCancel autoFocus>Keep appointment</AlertDialogCancel>
            <Button variant="destructive" loading={loading} onClick={submit}>
              Cancel appointment
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      )}
    </AlertDialog>
  );
}

export function RescheduleAppointmentDialog({ appointment, onClose }: Props) {
  const { clinic } = useSession();
  const tz = clinic.timeZone;
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const availability = useQuery(AVAILABILITY_QUERY, {
    variables: { doctorId: appointment?.doctorId ?? '' },
    skip: !appointment,
    fetchPolicy: 'network-only',
  });
  const days = availability.data?.doctorAvailability ?? [];
  const day = days.find((d) => d.date === date) ?? null;

  useEffect(() => {
    setDate(null);
    setSlot(null);
    setProblem(null);
  }, [appointment?.id]);

  useEffect(() => {
    if (!availability.data) return;
    const current = availability.data.doctorAvailability.find((d) => d.date === date);
    if (!current || current.freeCount === 0) {
      setDate(availability.data.doctorAvailability.find((d) => d.freeCount > 0)?.date ?? null);
      setSlot(null);
    }
  }, [availability.data, date]);

  const [reschedule, { loading }] = useMutation(RESCHEDULE_APPOINTMENT, { refetchQueries: REFRESH });

  const submit = async () => {
    if (!appointment || !slot) return;
    setProblem(null);
    try {
      await reschedule({ variables: { input: { appointmentId: appointment.id, newStartTime: slot } } });
      toast.success(`Moved ${appointment.appointmentCode} to ${formatDate(slot, tz)} at ${formatTime12(slot, tz)}.`);
      onClose();
    } catch (e) {
      const ce = clinicError(e);
      if (ce?.code === 'SLOT_ALREADY_BOOKED' || ce?.code === 'SLOT_NOT_AVAILABLE') {
        setProblem('That time was just taken. Times are refreshed; pick another.');
        setSlot(null);
        await availability.refetch();
      } else if (ce?.code === 'PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT') {
        setProblem('The patient already has another upcoming visit with this doctor.');
      } else {
        toast.error(errorMessage(e));
      }
    }
  };

  const history = appointment?.rescheduleHistory ?? [];

  return (
    <Dialog open={!!appointment} onOpenChange={(open) => !open && onClose()}>
      {appointment && (
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Reschedule {appointment.appointmentCode}</DialogTitle>
            <DialogDescription>
              {appointment.patientName} with {appointment.doctorName}. Same doctor; to change doctor, cancel and book again.
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="rounded-md border p-3">
              <p className="text-xs text-muted-foreground">Now</p>
              <p className="font-medium">
                {formatDate(appointment.startTime, tz)} · {formatTime12(appointment.startTime, tz)}
              </p>
            </div>
            <div className="rounded-md border border-primary/40 bg-accent p-3">
              <p className="text-xs text-muted-foreground">New</p>
              <p className="font-medium">{slot ? `${formatDate(slot, tz)} · ${formatTime12(slot, tz)}` : 'Pick a time'}</p>
            </div>
          </div>
          {availability.loading && !availability.data ? (
            <p className="text-sm text-muted-foreground">Loading free times…</p>
          ) : (
            <>
              <DateStrip
                days={days}
                selected={date}
                onSelect={(d) => {
                  setDate(d);
                  setSlot(null);
                }}
              />
              {day && (
                <div className="grid gap-2">
                  <p className="text-sm font-medium">{formatLocalDateLong(day.date)}</p>
                  <SlotChips day={day} timeZone={tz} selected={slot} onSelect={setSlot} />
                </div>
              )}
            </>
          )}
          {problem && (
            <p role="alert" className="text-sm text-destructive">
              {problem}
            </p>
          )}
          {history.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">
                History ({history.length} earlier change{history.length > 1 ? 's' : ''})
              </summary>
              <ul className="mt-2 grid gap-1">
                {history.map((h) => (
                  <li key={h.at}>
                    Moved from {formatDate(h.fromStart, tz)} {formatTime12(h.fromStart, tz)} to {formatDate(h.toStart, tz)}{' '}
                    {formatTime12(h.toStart, tz)} by {h.by.name} on {formatStamp(h.at, tz)}.
                  </li>
                ))}
              </ul>
            </details>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Close</Button>
            </DialogClose>
            <Button disabled={!slot} loading={loading} onClick={submit}>
              {slot ? `Move to ${formatDate(slot, tz)} · ${formatTime12(slot, tz)}` : 'Move appointment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
