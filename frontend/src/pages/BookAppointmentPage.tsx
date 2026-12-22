import { useMutation, useQuery } from '@apollo/client/react';
import type { ClinicErrorExtensions, Patient } from '@clinic/contracts';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { PatientPicker } from '@/components/PatientPicker';
import { DateStrip, SlotChips } from '@/components/SlotPicker';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AVAILABILITY_QUERY, BOOK_APPOINTMENT, DOCTORS_QUERY, PATIENT_QUERY } from '@/graphql/operations';
import { formatDate, formatLocalDateLong, formatTime12, zoneAbbreviation } from '@/lib/dates';
import { clinicError, errorMessage } from '@/lib/errors';
import { scheduleSummary } from '@/lib/schedule';

type PatientLite = Pick<Patient, 'id' | 'patientCode' | 'firstName' | 'lastName' | 'dateOfBirth'>;

type Problem =
  | { kind: 'existing'; existing: NonNullable<ClinicErrorExtensions['existingAppointment']> }
  | { kind: 'taken'; message: string };

export function BookAppointmentPage() {
  const { clinic } = useSession();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const presetPatientId = params.get('patientId');

  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);

  const preset = useQuery(PATIENT_QUERY, { variables: { id: presetPatientId ?? '' }, skip: !presetPatientId });
  useEffect(() => {
    if (preset.data?.patient) setPatient(preset.data.patient);
  }, [preset.data]);

  const doctors = useQuery(DOCTORS_QUERY);
  const doctor = doctors.data?.doctors.find((d) => d.id === doctorId) ?? null;

  const availability = useQuery(AVAILABILITY_QUERY, {
    variables: { doctorId },
    skip: !doctorId,
    fetchPolicy: 'cache-and-network',
  });
  const days = availability.data?.doctorAvailability ?? [];
  const day = days.find((d) => d.date === date) ?? null;

  // Pick the first date with a free slot when a doctor is chosen, and drop a choice that is no longer free.
  useEffect(() => {
    if (!availability.data) return;
    const list = availability.data.doctorAvailability;
    const current = list.find((d) => d.date === date);
    if (!current || current.freeCount === 0) {
      setDate(list.find((d) => d.freeCount > 0)?.date ?? null);
      setSlot(null);
    } else if (slot && !current.slots.some((s) => s.startTime === slot && s.status === 'FREE')) {
      setSlot(null);
    }
  }, [availability.data, date, slot]);

  const [book, { loading: booking }] = useMutation(BOOK_APPOINTMENT);

  const confirm = async () => {
    if (!patient || !doctorId || !slot) return;
    setProblem(null);
    try {
      const { data } = await book({ variables: { input: { patientId: patient.id, doctorId, startTime: slot } } });
      if (data) {
        const a = data.bookAppointment;
        toast.success(
          `Booked ${a.appointmentCode}: ${a.patientName} with ${a.doctorName} on ${formatDate(a.startTime, clinic.timeZone)} at ${formatTime12(a.startTime, clinic.timeZone)}.`,
        );
        navigate('/appointments');
      }
    } catch (e) {
      const ce = clinicError(e);
      if (ce?.code === 'PATIENT_ALREADY_HAS_UPCOMING_APPOINTMENT' && ce.existingAppointment) {
        setProblem({ kind: 'existing', existing: ce.existingAppointment });
      } else if (ce?.code === 'SLOT_ALREADY_BOOKED' || ce?.code === 'SLOT_NOT_AVAILABLE') {
        setProblem({
          kind: 'taken',
          message:
            ce.code === 'SLOT_ALREADY_BOOKED'
              ? 'That time was just taken. Another booking got there first. Times are refreshed; pick another.'
              : 'That time can no longer be booked. Times are refreshed; pick another.',
        });
        setSlot(null);
        await availability.refetch();
      } else {
        toast.error(errorMessage(e));
      }
    }
  };

  const tz = zoneAbbreviation(clinic.timeZone);

  return (
    <>
      <PageHeader title="Book appointment" description="Pick a patient, a doctor and a free 30-minute slot." />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardContent className="grid gap-6 pt-6">
            <section className="grid gap-2" aria-labelledby="step-patient">
              <h2 id="step-patient" className="text-sm font-semibold">
                1. Patient
              </h2>
              <PatientPicker
                value={patient}
                onChange={(p) => {
                  setPatient(p);
                  setProblem(null);
                }}
              />
            </section>

            <section className="grid gap-2">
              <Label htmlFor="doctor" className="font-semibold">
                2. Doctor
              </Label>
              <NativeSelect
                id="doctor"
                value={doctorId}
                onChange={(e) => {
                  setDoctorId(e.target.value);
                  setDate(null);
                  setSlot(null);
                  setProblem(null);
                }}
              >
                <option value="">Choose a doctor</option>
                {doctors.data?.doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} · {d.specialization}
                  </option>
                ))}
              </NativeSelect>
              {doctor && <p className="text-xs text-muted-foreground">{scheduleSummary(doctor.weeklySchedule)}</p>}
            </section>

            {doctorId && (
              <section className="grid gap-2" aria-labelledby="step-date">
                <div className="flex items-baseline justify-between">
                  <h2 id="step-date" className="text-sm font-semibold">
                    3. Date
                  </h2>
                  <span className="text-xs text-muted-foreground">Next {days.length} days · dashed = no slots</span>
                </div>
                {availability.loading && !availability.data ? (
                  <p className="text-sm text-muted-foreground">Loading free times…</p>
                ) : (
                  <DateStrip
                    days={days}
                    selected={date}
                    onSelect={(d) => {
                      setDate(d);
                      setSlot(null);
                    }}
                  />
                )}
              </section>
            )}

            {day && (
              <section className="grid gap-2" aria-labelledby="step-time">
                <div className="flex items-baseline justify-between">
                  <h2 id="step-time" className="text-sm font-semibold">
                    4. Time · {formatLocalDateLong(day.date)}
                  </h2>
                  <span className="text-xs text-muted-foreground">{day.freeCount} free · 30 minutes each</span>
                </div>
                <SlotChips day={day} timeZone={clinic.timeZone} selected={slot} onSelect={setSlot} />
              </section>
            )}
          </CardContent>
        </Card>

        <Card className="lg:sticky lg:top-8">
          <CardHeader>
            <CardTitle>Summary</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <dl className="grid gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Patient</dt>
                <dd>{patient ? `${patient.firstName} ${patient.lastName} · ${patient.patientCode}` : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Doctor</dt>
                <dd>{doctor ? `${doctor.name} · ${doctor.specialization}` : '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">When</dt>
                <dd>
                  {slot ? `${formatDate(slot, clinic.timeZone)}, ${formatTime12(slot, clinic.timeZone)} ${tz}` : '—'}
                </dd>
              </div>
            </dl>
            {problem?.kind === 'existing' && (
              <div role="alert" className="grid gap-1 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm">
                <p className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="size-4 text-warning" aria-hidden="true" />
                  {patient?.firstName} already has an upcoming visit with {doctor?.name}
                </p>
                <p>
                  {problem.existing.appointmentCode} on {formatDate(problem.existing.startTime, clinic.timeZone)} at{' '}
                  {formatTime12(problem.existing.startTime, clinic.timeZone)}.{' '}
                  <Link className="font-medium text-primary underline" to={`/appointments?reschedule=${problem.existing.id}`}>
                    Reschedule that one
                  </Link>{' '}
                  instead.
                </p>
              </div>
            )}
            {problem?.kind === 'taken' && (
              <p role="alert" className="rounded-md border border-destructive/30 bg-red-50 p-3 text-sm text-destructive">
                {problem.message}
              </p>
            )}
            <Button onClick={confirm} disabled={!patient || !doctorId || !slot} loading={booking}>
              Confirm booking
            </Button>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
