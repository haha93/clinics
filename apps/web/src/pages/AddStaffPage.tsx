import { useMutation } from '@apollo/client/react';
import type { CreateStaffResult } from '@clinic/contracts';
import { zodResolver } from '@hookform/resolvers/zod';
import { KeyRound } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input, NativeSelect } from '@/components/ui/input';
import { CREATE_STAFF } from '@/graphql/operations';
import { clinicError, errorMessage } from '@/lib/errors';
import { staffSchema, type StaffFormInput, type StaffFormOutput } from '@/lib/validation';

const EMPTY: StaffFormInput = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  designation: '',
  department: '',
  dateOfJoining: '',
  experienceYears: '',
  role: 'RECEPTIONIST',
};

export function AddStaffPage() {
  const { clinic } = useSession();
  const navigate = useNavigate();
  const schema = useMemo(() => staffSchema(clinic.today), [clinic.today]);
  const [created, setCreated] = useState<CreateStaffResult | null>(null);
  // The result holds a password, so it must not stay in the cache.
  const [createStaff] = useMutation(CREATE_STAFF, { fetchPolicy: 'no-cache' });

  const form = useForm<StaffFormInput, unknown, StaffFormOutput>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: EMPTY,
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const { data } = await createStaff({ variables: { input: values } });
      if (data) {
        setCreated(data.createStaff);
        form.reset(EMPTY);
      }
    } catch (e) {
      const ce = clinicError(e);
      const known = ce?.fieldErrors?.filter((fe) => fe.field in EMPTY) ?? [];
      // Focus only the first bad field. Moving focus on would blur it, and that clears its server error.
      known.forEach((fe, i) =>
        form.setError(fe.field as keyof StaffFormInput, { type: 'server', message: fe.message }, { shouldFocus: i === 0 }),
      );
      if (known.length === 0) toast.error(errorMessage(e));
    }
  });

  return (
    <>
      <PageHeader title="Add staff" description="Creates a login and a staff profile." />
      {created && (
        <div role="status" className="flex max-w-2xl items-start gap-3 rounded-lg border border-primary/30 bg-accent p-4">
          <KeyRound className="mt-0.5 size-5 text-primary" aria-hidden="true" />
          <div className="grid gap-2 text-sm">
            <p className="text-base font-semibold">
              {created.staff.firstName} {created.staff.lastName} added · {created.staff.staffCode}
            </p>
            <p>
              Give them these sign-in details now. The password is <strong>shown only once</strong>, and they choose their own
              when they first sign in.
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{created.staff.email}</dd>
              <dt className="text-muted-foreground">Temporary password</dt>
              <dd className="font-mono break-all">{created.temporaryPassword}</dd>
            </dl>
          </div>
        </div>
      )}
      <Card className="max-w-2xl">
        <form noValidate onSubmit={onSubmit}>
          <CardHeader>
            <CardTitle>Staff details</CardTitle>
            <CardDescription>All fields are required. The staff ID is created when you save.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field id="firstName" label="First name" error={errors.firstName?.message}>
              {(aria) => <Input autoComplete="off" {...aria} {...form.register('firstName')} />}
            </Field>
            <Field id="lastName" label="Last name" error={errors.lastName?.message}>
              {(aria) => <Input autoComplete="off" {...aria} {...form.register('lastName')} />}
            </Field>
            <Field id="email" label="Email" description="They sign in with this." error={errors.email?.message}>
              {(aria) => <Input type="email" autoComplete="off" {...aria} {...form.register('email')} />}
            </Field>
            <Field id="phone" label="Mobile" error={errors.phone?.message}>
              {(aria) => <Input type="tel" placeholder="98765 43210" autoComplete="off" {...aria} {...form.register('phone')} />}
            </Field>
            <Field id="designation" label="Designation" error={errors.designation?.message}>
              {(aria) => <Input placeholder="e.g. Front Desk Executive" {...aria} {...form.register('designation')} />}
            </Field>
            <Field id="department" label="Department" error={errors.department?.message}>
              {(aria) => <Input placeholder="e.g. Reception" {...aria} {...form.register('department')} />}
            </Field>
            <Field id="dateOfJoining" label="Date of joining" error={errors.dateOfJoining?.message}>
              {(aria) => <Input type="date" max={clinic.today} {...aria} {...form.register('dateOfJoining')} />}
            </Field>
            <Field id="experienceYears" label="Experience (years)" error={errors.experienceYears?.message}>
              {(aria) => <Input type="number" min={0} max={70} step={0.5} {...aria} {...form.register('experienceYears')} />}
            </Field>
            <Field
              id="role"
              label="Role"
              className="sm:col-span-2"
              description="Receptionists handle patients and appointments. Admins can also change doctor schedules, see notifications and manage staff."
              error={errors.role?.message}
            >
              {(aria) => (
                <NativeSelect {...aria} {...form.register('role')}>
                  <option value="RECEPTIONIST">Receptionist</option>
                  <option value="ADMIN">Admin</option>
                </NativeSelect>
              )}
            </Field>
          </CardContent>
          <CardFooter className="justify-end">
            <Button type="button" variant="outline" onClick={() => navigate('/admin/staff')}>
              Back to staff
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Add staff
            </Button>
          </CardFooter>
        </form>
      </Card>
    </>
  );
}
