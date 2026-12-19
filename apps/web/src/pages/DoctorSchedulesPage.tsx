import { useMutation, useQuery } from '@apollo/client/react';
import type { Doctor, ScheduleBlockInput, Weekday } from '@clinic/contracts';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AFFECTED_BY_UNAVAILABILITY_QUERY,
  DOCTOR_UNAVAILABILITY_QUERY,
  DOCTORS_QUERY,
  MARK_DOCTOR_UNAVAILABLE,
  REMOVE_DOCTOR_UNAVAILABILITY,
  UPDATE_DOCTOR_SCHEDULE,
} from '@/graphql/operations';
import { formatLocalDateLong, formatLocalTime12, formatTime12, timeFromMinutes, WEEKDAY_NAMES, WEEKDAYS } from '@/lib/dates';
import { clinicError, errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

/** 00:00 to 24:00 in 30-minute steps; 24:00 is not valid, so the list stops at 23:30. */
const TIMES = Array.from({ length: 48 }, (_, i) => timeFromMinutes(i * 30));

type Block = ScheduleBlockInput & { key: string };

let nextKey = 0;
const withKeys = (blocks: ScheduleBlockInput[]): Block[] =>
  blocks.map((b) => ({ day: b.day, start: b.start, end: b.end, key: String(nextKey++) }));

/** Messages per block key: end not after start, or overlapping an earlier block on the same day. */
export function scheduleProblems(blocks: Block[]): Map<string, string> {
  const problems = new Map<string, string>();
  for (const day of WEEKDAYS) {
    const list = blocks.filter((b) => b.day === day).sort((a, b) => a.start.localeCompare(b.start));
    list.forEach((b, i) => {
      if (b.end <= b.start) problems.set(b.key, 'End must be after start.');
      const prev = list[i - 1];
      if (prev && b.start < prev.end)
        problems.set(
          b.key,
          `${b.start} – ${b.end} overlaps ${prev.start} – ${prev.end}. Blocks on the same day can’t overlap.`,
        );
    });
  }
  return problems;
}

function WeeklyHours({ doctor }: { doctor: Doctor }) {
  const [blocks, setBlocks] = useState<Block[]>(() => withKeys(doctor.weeklySchedule));
  useEffect(() => setBlocks(withKeys(doctor.weeklySchedule)), [doctor]);
  const [save, { loading }] = useMutation(UPDATE_DOCTOR_SCHEDULE);

  const problems = useMemo(() => scheduleProblems(blocks), [blocks]);
  const dirty =
    JSON.stringify(blocks.map(({ day, start, end }) => ({ day, start, end }))) !==
    JSON.stringify(doctor.weeklySchedule.map(({ day, start, end }) => ({ day, start, end })));

  const change = (key: string, patch: Partial<ScheduleBlockInput>) =>
    setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  const add = (day: Weekday) =>
    setBlocks((bs) => {
      const last = bs.filter((b) => b.day === day).sort((a, b) => a.end.localeCompare(b.end)).at(-1);
      const start = last ? last.end : '09:00';
      const startIdx = TIMES.indexOf(start);
      const end = TIMES[Math.min(startIdx + 2, TIMES.length - 1)] ?? '23:30';
      return [...bs, ...withKeys([{ day, start, end }])];
    });

  const submit = async () => {
    try {
      const weeklySchedule = [...blocks]
        .sort((a, b) => WEEKDAYS.indexOf(a.day) - WEEKDAYS.indexOf(b.day) || a.start.localeCompare(b.start))
        .map(({ day, start, end }) => ({ day, start, end }));
      await save({ variables: { input: { doctorId: doctor.id, weeklySchedule } } });
      toast.success(`Saved weekly hours for ${doctor.name}.`);
    } catch (e) {
      const ce = clinicError(e);
      toast.error(ce?.fieldErrors?.[0]?.message ?? errorMessage(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Weekly hours · {doctor.name}</CardTitle>
        <CardDescription>Times on :00 or :30 · split into 30-minute slots</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-1">
        {WEEKDAYS.map((day) => {
          const list = blocks.filter((b) => b.day === day);
          return (
            <div key={day} className="grid gap-2 border-b py-3 last:border-0 sm:grid-cols-[120px_1fr]">
              <p className="pt-1.5 font-medium">{WEEKDAY_NAMES[day]}</p>
              <div className="grid gap-2">
                {list.length === 0 && <p className="pt-1.5 text-muted-foreground">Not working</p>}
                {list.map((b, i) => {
                  const problem = problems.get(b.key);
                  return (
                    <div key={b.key} className="grid gap-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <NativeSelect
                          aria-label={`${WEEKDAY_NAMES[day]} block ${i + 1} start`}
                          aria-invalid={!!problem}
                          className="w-24"
                          value={b.start}
                          onChange={(e) => change(b.key, { start: e.target.value })}
                        >
                          {TIMES.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </NativeSelect>
                        <span aria-hidden="true">–</span>
                        <NativeSelect
                          aria-label={`${WEEKDAY_NAMES[day]} block ${i + 1} end`}
                          aria-invalid={!!problem}
                          className="w-24"
                          value={b.end}
                          onChange={(e) => change(b.key, { end: e.target.value })}
                        >
                          {TIMES.map((t) => (
                            <option key={t}>{t}</option>
                          ))}
                        </NativeSelect>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${WEEKDAY_NAMES[day]} ${b.start} – ${b.end}`}
                          onClick={() => setBlocks((bs) => bs.filter((x) => x.key !== b.key))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                      {problem && (
                        <p className="text-xs text-destructive" role="alert">
                          {problem}
                        </p>
                      )}
                    </div>
                  );
                })}
                <div>
                  <Button variant="link" size="sm" onClick={() => add(day)} aria-label={`Add hours on ${WEEKDAY_NAMES[day]}`}>
                    <Plus /> Add hours
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
      </CardContent>
      <CardFooter className="justify-between">
        <p className="text-xs text-muted-foreground">
          {dirty ? 'Unsaved changes. Appointments already booked are not affected.' : 'Appointments already booked are not affected by changes.'}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!dirty} onClick={() => setBlocks(withKeys(doctor.weeklySchedule))}>
            Discard
          </Button>
          <Button disabled={!dirty || problems.size > 0} loading={loading} onClick={submit}>
            Save hours
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

function TimeOff({ doctor }: { doctor: Doctor }) {
  const { clinic } = useSession();
  const [date, setDate] = useState('');
  const [partial, setPartial] = useState(false);
  const [startTime, setStartTime] = useState('14:00');
  const [endTime, setEndTime] = useState('17:00');
  const [reason, setReason] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);

  const list = useQuery(DOCTOR_UNAVAILABILITY_QUERY, { variables: { doctorId: doctor.id } });
  const period = {
    doctorId: doctor.id,
    date,
    startTime: partial ? startTime : null,
    endTime: partial ? endTime : null,
  };
  const rangeOk = !partial || endTime > startTime;
  const preview = useQuery(AFFECTED_BY_UNAVAILABILITY_QUERY, {
    // The preview ignores the reason. Sending it would reload the warning on every key press.
    variables: { input: { ...period, reason: '' } },
    skip: !date || date < clinic.today || !rangeOk,
    fetchPolicy: 'network-only',
  });
  const affected = preview.data?.appointmentsAffectedByUnavailability ?? [];

  const refresh = ['DoctorUnavailability', 'AppointmentsAffectedByUnavailability'];
  const [mark, { loading }] = useMutation(MARK_DOCTOR_UNAVAILABLE, { refetchQueries: refresh });
  const [remove, { loading: removing }] = useMutation(REMOVE_DOCTOR_UNAVAILABILITY, { refetchQueries: refresh });

  const valid = date >= clinic.today && rangeOk && reason.trim().length > 0 && reason.trim().length <= 200;

  const submit = async () => {
    setFieldError(null);
    try {
      const { data } = await mark({ variables: { input: { ...period, reason: reason.trim() } } });
      const n = data?.markDoctorUnavailable.cancelledAppointments.length ?? 0;
      toast.success(`${doctor.name} marked unavailable on ${formatLocalDateLong(date)}.${n ? ` ${n} appointment${n > 1 ? 's' : ''} cancelled.` : ''}`);
      setDate('');
      setReason('');
      setPartial(false);
    } catch (e) {
      const ce = clinicError(e);
      if (ce?.fieldErrors?.[0]) setFieldError(ce.fieldErrors[0].message);
      else toast.error(errorMessage(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Time off</CardTitle>
        <CardDescription>Block a whole day or part of one. No slots are offered in that time.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="off-date">Date</Label>
            <Input id="off-date" type="date" min={clinic.today} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-medium">Hours</legend>
            <div className="flex gap-4 pt-1.5 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="off-hours" checked={!partial} onChange={() => setPartial(false)} /> Whole day
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="off-hours" checked={partial} onChange={() => setPartial(true)} /> Part of day
              </label>
            </div>
          </fieldset>
          {partial && (
            <div className="flex items-end gap-2 sm:col-span-2">
              <div className="grid gap-2">
                <Label htmlFor="off-start">From</Label>
                <NativeSelect id="off-start" className="w-28" value={startTime} onChange={(e) => setStartTime(e.target.value)}>
                  {TIMES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="off-end">To</Label>
                <NativeSelect id="off-end" className="w-28" value={endTime} onChange={(e) => setEndTime(e.target.value)}>
                  {TIMES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </NativeSelect>
              </div>
              {!rangeOk && <p className="pb-2 text-xs text-destructive">End must be after start.</p>}
            </div>
          )}
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor="off-reason">Reason</Label>
            <Input id="off-reason" maxLength={200} placeholder="e.g. Medical conference" value={reason} onChange={(e) => setReason(e.target.value)} />
          </div>
        </div>
        {affected.length > 0 && (
          <div role="status" className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
            <p className="font-medium">
              {affected.length} booked appointment{affected.length > 1 ? 's' : ''} in this time will be cancelled
            </p>
            <p className="text-muted-foreground">
              {affected
                .map((a) => `${a.appointmentCode} ${a.patientName} ${formatTime12(a.startTime, clinic.timeZone)}`)
                .join(' · ')}
              . Each gets the reason “Doctor unavailable” and a cancellation notice.
            </p>
          </div>
        )}
        {fieldError && (
          <p role="alert" className="text-sm text-destructive">
            {fieldError}
          </p>
        )}
        <div>
          <Button variant={affected.length ? 'destructive' : 'default'} disabled={!valid || preview.loading} loading={loading} onClick={submit}>
            {affected.length ? `Mark unavailable and cancel ${affected.length}` : 'Mark unavailable'}
          </Button>
        </div>

        <div className="grid gap-2 pt-2">
          <h3 className="font-semibold">Upcoming time off</h3>
          {list.data?.doctorUnavailability.length === 0 ? (
            <p className="text-sm text-muted-foreground">None planned.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Hours</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data?.doctorUnavailability.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>{formatLocalDateLong(u.date)}</TableCell>
                    <TableCell>
                      {u.startTime && u.endTime ? `${formatLocalTime12(u.startTime)} – ${formatLocalTime12(u.endTime)}` : 'Whole day'}
                    </TableCell>
                    <TableCell>{u.reason}</TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={removing}
                        onClick={async () => {
                          try {
                            await remove({ variables: { id: u.id } });
                            toast.success('Time off removed. Appointments it cancelled stay cancelled.');
                          } catch (e) {
                            toast.error(errorMessage(e));
                          }
                        }}
                      >
                        Remove
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function DoctorSchedulesPage() {
  const { data, error } = useQuery(DOCTORS_QUERY);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const doctors = (data?.doctors ?? []).filter((d) =>
    `${d.name} ${d.specialization} ${d.doctorCode}`.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const doctor = data?.doctors.find((d) => d.id === selectedId) ?? data?.doctors[0] ?? null;

  return (
    <>
      <PageHeader title="Doctor schedules" description="Set weekly hours and time off. Admins only." />
      {error && (
        <p role="alert" className="text-destructive">
          {errorMessage(error)}
        </p>
      )}
      <div className="grid items-start gap-6 lg:grid-cols-[240px_1fr]">
        <Card className="p-3">
          <Input aria-label="Find doctor" placeholder="Find doctor" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <ul className="mt-2 grid gap-1" aria-label="Doctors">
            {doctors.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  aria-current={d.id === doctor?.id ? 'true' : undefined}
                  onClick={() => setSelectedId(d.id)}
                  className={cn(
                    'w-full rounded-md px-3 py-2 text-left outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                    d.id === doctor?.id ? 'bg-accent text-accent-foreground' : 'hover:bg-muted',
                  )}
                >
                  <span className="block font-medium">{d.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {d.specialization} · {d.doctorCode}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
        {doctor && (
          <div className="grid gap-6">
            <WeeklyHours key={`hours-${doctor.id}`} doctor={doctor} />
            <TimeOff key={`off-${doctor.id}`} doctor={doctor} />
          </div>
        )}
      </div>
    </>
  );
}
