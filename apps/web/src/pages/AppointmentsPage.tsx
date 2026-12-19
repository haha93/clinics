import { useQuery } from '@apollo/client/react';
import type { Appointment, AppointmentFilter, AppointmentStatus } from '@clinic/contracts';
import { CalendarPlus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useSession } from '@/auth/session';
import { CancelAppointmentDialog, RescheduleAppointmentDialog } from '@/components/AppointmentDialogs';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { StatusBadge } from '@/components/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { APPOINTMENT_QUERY, APPOINTMENTS_QUERY, DOCTORS_QUERY } from '@/graphql/operations';
import { addDays, formatDate, formatTime12, zoneAbbreviation } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';

const PAGE_SIZE = 10;

const RANGES = {
  upcoming: 'Today onwards',
  today: 'Today',
  next7: 'Next 7 days',
  past7: 'Past 7 days',
  all: 'All dates',
} as const;
type Range = keyof typeof RANGES;

function rangeFilter(range: Range, today: string): Pick<AppointmentFilter, 'dateFrom' | 'dateTo'> {
  switch (range) {
    case 'today':
      return { dateFrom: today, dateTo: today };
    case 'next7':
      return { dateFrom: today, dateTo: addDays(today, 6) };
    case 'past7':
      return { dateFrom: addDays(today, -7), dateTo: addDays(today, -1) };
    case 'all':
      return {};
    default:
      return { dateFrom: today };
  }
}

export function AppointmentsPage() {
  const { clinic } = useSession();
  const tz = clinic.timeZone;
  const [params, setParams] = useSearchParams();
  const range = (params.get('range') as Range | null) ?? 'upcoming';
  const doctorId = params.get('doctor') ?? '';
  const status = (params.get('status') as AppointmentStatus | null) ?? '';
  const search = params.get('q') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const [text, setText] = useState(search);

  const [toCancel, setToCancel] = useState<Appointment | null>(null);
  const [toMove, setToMove] = useState<Appointment | null>(null);

  const update = (changes: Record<string, string | null>) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      for (const [k, v] of Object.entries(changes)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      if (!('page' in changes)) next.delete('page');
      return next;
    });

  useEffect(() => {
    if (text.trim() === search) return;
    const t = setTimeout(() => update({ q: text.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [text, search]);

  // "Reschedule that one instead" from booking opens this page with ?reschedule=<id>.
  const rescheduleId = params.get('reschedule');
  const linked = useQuery(APPOINTMENT_QUERY, { variables: { id: rescheduleId ?? '' }, skip: !rescheduleId });
  useEffect(() => {
    if (linked.data?.appointment) setToMove(linked.data.appointment);
  }, [linked.data]);

  const filter: AppointmentFilter = {
    ...rangeFilter(range, clinic.today),
    doctorId: doctorId || null,
    statuses: status ? [status] : null,
    search: search || null,
  };
  const { data, previousData, loading, error } = useQuery(APPOINTMENTS_QUERY, {
    variables: { filter, sort: range === 'past7' ? 'DESC' : 'ASC', page, pageSize: PAGE_SIZE },
    fetchPolicy: 'cache-and-network',
  });
  const result = (data ?? previousData)?.appointments;
  const doctors = useQuery(DOCTORS_QUERY);
  const specialization = new Map(doctors.data?.doctors.map((d) => [d.id, d.specialization]));

  const now = new Date();
  const filtered = range !== 'upcoming' || doctorId || status || search;

  return (
    <>
      <PageHeader
        title="Appointments"
        description="Reschedule and Cancel appear only on upcoming booked appointments."
        actions={
          <Button asChild>
            <Link to="/appointments/book">
              <CalendarPlus /> Book appointment
            </Link>
          </Button>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="f-range">Date</Label>
          <NativeSelect id="f-range" className="w-40" value={range} onChange={(e) => update({ range: e.target.value })}>
            {Object.entries(RANGES).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="f-doctor">Doctor</Label>
          <NativeSelect id="f-doctor" className="w-48" value={doctorId} onChange={(e) => update({ doctor: e.target.value })}>
            <option value="">All doctors</option>
            {doctors.data?.doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="f-status">Status</Label>
          <NativeSelect id="f-status" className="w-36" value={status} onChange={(e) => update({ status: e.target.value })}>
            <option value="">All statuses</option>
            <option value="BOOKED">Booked</option>
            <option value="CANCELLED">Cancelled</option>
          </NativeSelect>
        </div>
        <div className="relative min-w-56 flex-1">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search appointments"
            placeholder="Appointment ID or patient"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setText('');
              setParams(new URLSearchParams());
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      <Card className="overflow-hidden">
        {error ? (
          <p className="p-6 text-destructive" role="alert">
            {errorMessage(error)}
          </p>
        ) : (
          <Table aria-busy={loading}>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Patient</TableHead>
                <TableHead>Doctor</TableHead>
                <TableHead>Date and time</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!result && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Loading appointments…
                  </TableCell>
                </TableRow>
              )}
              {result?.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    No appointments match these filters.
                  </TableCell>
                </TableRow>
              )}
              {result?.items.map((a) => {
                const changeable = a.status === 'BOOKED' && new Date(a.startTime) > now;
                return (
                  <TableRow key={a.id}>
                    <TableCell className="font-semibold tabular">{a.appointmentCode}</TableCell>
                    <TableCell>
                      <div>{a.patientName}</div>
                      <div className="text-xs text-muted-foreground tabular">{a.patientCode}</div>
                    </TableCell>
                    <TableCell>
                      <div>{a.doctorName}</div>
                      <div className="text-xs text-muted-foreground">{specialization.get(a.doctorId) ?? a.doctorCode}</div>
                    </TableCell>
                    <TableCell className="tabular">
                      <div>{formatDate(a.startTime, tz)}</div>
                      <div className="text-xs text-muted-foreground">{formatTime12(a.startTime, tz)}</div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge appointment={a} now={now} />
                      {a.status === 'CANCELLED' && a.cancellationReason && (
                        <div className="mt-1 text-xs text-muted-foreground">{a.cancellationReason}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      {changeable && (
                        <span className="inline-flex gap-2">
                          <Button variant="outline" size="sm" onClick={() => setToMove(a)} aria-label={`Reschedule ${a.appointmentCode}`}>
                            Reschedule
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setToCancel(a)}
                            aria-label={`Cancel ${a.appointmentCode}`}
                          >
                            Cancel
                          </Button>
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {result && result.pageInfo.totalItems > 0 && (
          <Pagination
            pageInfo={result.pageInfo}
            noun="appointments"
            note={`times in ${zoneAbbreviation(tz)}`}
            onPage={(n) => update({ page: String(n) })}
          />
        )}
      </Card>
      <CancelAppointmentDialog appointment={toCancel} onClose={() => setToCancel(null)} />
      <RescheduleAppointmentDialog
        appointment={toMove}
        onClose={() => {
          setToMove(null);
          if (rescheduleId) update({ reschedule: null, page: params.get('page') });
        }}
      />
    </>
  );
}
