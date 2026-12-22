import type { Appointment } from '@clinic/contracts';
import { Badge } from '@/components/ui/badge';

/** Booked, Cancelled, or Completed for a BOOKED appointment whose time has passed. */
export function StatusBadge({ appointment, now = new Date() }: { appointment: Pick<Appointment, 'status' | 'startTime' | 'cancellationReason' | 'rescheduleHistory'>; now?: Date }) {
  const past = new Date(appointment.startTime) <= now;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {appointment.status === 'CANCELLED' ? (
        <Badge variant="cancelled" title={appointment.cancellationReason ?? undefined}>
          Cancelled
        </Badge>
      ) : past ? (
        <Badge variant="completed">Completed</Badge>
      ) : (
        <Badge variant="booked">Booked</Badge>
      )}
      {appointment.status === 'BOOKED' && appointment.rescheduleHistory.length > 0 && <Badge variant="rescheduled">Rescheduled</Badge>}
    </span>
  );
}
