import { useMutation } from '@apollo/client/react';
import type { Patient } from '@clinic/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { REGISTER_PATIENT } from '@/graphql/operations';
import { clinicError, errorMessage } from '@/lib/errors';
import { patientSchema, type PatientFormInput, type PatientFormOutput } from '@/lib/validation';

const FIELDS = ['firstName', 'lastName', 'dateOfBirth', 'email', 'phone'] as const;
const EMPTY: PatientFormInput = { firstName: '', lastName: '', dateOfBirth: '', email: '', phone: '' };

export function RegisterPatientPage() {
  const { clinic } = useSession();
  const navigate = useNavigate();
  const schema = useMemo(() => patientSchema(clinic.today), [clinic.today]);
  const [registered, setRegistered] = useState<Patient | null>(null);
  const [existing, setExisting] = useState<Partial<Record<(typeof FIELDS)[number], string>>>({});
  const [register] = useMutation(REGISTER_PATIENT);

  const form = useForm<PatientFormInput, unknown, PatientFormOutput>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: EMPTY,
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setExisting({});
    try {
      const { data } = await register({ variables: { input: values } });
      if (data) {
        setRegistered(data.registerPatient);
        form.reset(EMPTY);
      }
    } catch (e) {
      const ce = clinicError(e);
      if (ce?.code === 'VALIDATION_FAILED' && ce.fieldErrors?.length) {
        const links: typeof existing = {};
        // Focus only the first bad field. Moving focus on would blur it, and that clears its server error.
        let shouldFocus = true;
        for (const fe of ce.fieldErrors) {
          const name = fe.field as (typeof FIELDS)[number];
          if (!FIELDS.includes(name)) continue;
          form.setError(name, { type: 'server', message: fe.message }, { shouldFocus });
          shouldFocus = false;
          if (fe.existingPatient) links[name] = fe.existingPatient.patientCode;
        }
        setExisting(links);
      } else {
        toast.error(errorMessage(e));
      }
    }
  });

  const errorFor = (name: (typeof FIELDS)[number]) => {
    const message = errors[name]?.message;
    if (!message) return undefined;
    const code = existing[name];
    return code ? (
      <>
        {message}{' '}
        <Link className="font-medium underline" to={`/patients?q=${code}`}>
          Open patient
        </Link>
      </>
    ) : (
      message
    );
  };

  return (
    <>
      <PageHeader title="Register patient" description="Add a new patient to the clinic." />
      {registered && (
        <div role="status" className="flex max-w-2xl items-start gap-3 rounded-lg border border-primary/30 bg-accent p-4">
          <CheckCircle2 className="mt-0.5 size-5 text-primary" aria-hidden="true" />
          <div className="grid gap-1">
            <p className="font-semibold">Patient registered · {registered.patientCode}</p>
            <p className="text-sm">
              {registered.firstName} {registered.lastName} is saved.{' '}
              <Link className="font-medium text-primary underline" to={`/appointments/book?patientId=${registered.id}`}>
                Book an appointment
              </Link>{' '}
              or register another.
            </p>
          </div>
        </div>
      )}
      <Card className="max-w-2xl">
        <form noValidate onSubmit={onSubmit}>
          <CardHeader>
            <CardTitle>Patient details</CardTitle>
            <CardDescription>All fields are required. The patient ID is created when you save.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field id="firstName" label="First name" error={errorFor('firstName')}>
              {(aria) => <Input autoComplete="off" {...aria} {...form.register('firstName')} />}
            </Field>
            <Field id="lastName" label="Last name" error={errorFor('lastName')}>
              {(aria) => <Input autoComplete="off" {...aria} {...form.register('lastName')} />}
            </Field>
            <Field id="dateOfBirth" label="Date of birth" error={errorFor('dateOfBirth')}>
              {(aria) => <Input type="date" max={clinic.today} {...aria} {...form.register('dateOfBirth')} />}
            </Field>
            <Field id="email" label="Email" description="We store email in lowercase." error={errorFor('email')}>
              {(aria) => <Input type="email" autoComplete="off" {...aria} {...form.register('email')} />}
            </Field>
            <Field
              id="phone"
              label="Mobile"
              className="sm:col-span-2"
              description="10-digit Indian mobile, or a number with a + country code."
              error={errorFor('phone')}
            >
              {(aria) => <Input type="tel" placeholder="98765 43210" {...aria} {...form.register('phone')} />}
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="button" variant="outline" onClick={() => navigate('/patients')}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Register patient
            </Button>
          </CardFooter>
        </form>
      </Card>
    </>
  );
}
