import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import type { StaffMember } from '@clinic/contracts';
import { Search, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { SET_STAFF_ACTIVE, SET_STAFF_ROLE, STAFF_QUERY } from '@/graphql/operations';
import { errorMessage } from '@/lib/errors';
import { formatPhone } from '@/lib/validation';

const PAGE_SIZE = 10;
const ROLE_LABEL = { ADMIN: 'Admin', RECEPTIONIST: 'Receptionist' } as const;

type Change = { kind: 'role' | 'active'; person: StaffMember };

const fullName = (p: StaffMember) => `${p.firstName} ${p.lastName}`;
const otherRole = (p: StaffMember) => (p.role === 'RECEPTIONIST' ? 'ADMIN' : 'RECEPTIONIST');

export function StaffPage() {
  const { me } = useSession();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const [text, setText] = useState(search);
  const [change, setChange] = useState<Change | null>(null);

  // Search runs 300 ms after typing stops, and goes back to page 1.
  useEffect(() => {
    if (text.trim() === search) return;
    const t = setTimeout(() => setParams(text.trim() ? { q: text.trim() } : {}), 300);
    return () => clearTimeout(t);
  }, [text, search, setParams]);

  const { data, previousData, loading, error } = useQuery(STAFF_QUERY, {
    variables: { search: search || null, page, pageSize: PAGE_SIZE },
    fetchPolicy: 'cache-and-network',
  });
  const result = (data ?? previousData)?.staff;

  const goTo = (n: number) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set('page', String(n));
      return next;
    });

  return (
    <>
      <PageHeader
        title="Staff"
        description="Who can sign in to Clinic Desk, and their role. Admins only."
        actions={
          <Button asChild>
            <Link to="/admin/staff/new">
              <UserPlus /> Add staff
            </Link>
          </Button>
        }
      />
      <div className="relative max-w-md">
        <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Search staff"
          placeholder="Search by name, staff ID or email"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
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
                <TableHead>Staff ID</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Contact</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(!result || result.items.length === 0) && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    {!result ? 'Loading staff…' : search ? `No staff match “${search}”.` : 'No staff yet.'}
                  </TableCell>
                </TableRow>
              )}
              {result?.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-semibold tabular">{p.staffCode}</TableCell>
                  <TableCell>
                    <p>{fullName(p)}</p>
                    <p className="text-xs text-muted-foreground">
                      {p.designation} · {p.department}
                    </p>
                  </TableCell>
                  <TableCell>
                    <p>{p.email}</p>
                    <p className="text-xs text-muted-foreground tabular">{formatPhone(p.phone)}</p>
                  </TableCell>
                  <TableCell>{p.role ? ROLE_LABEL[p.role] : 'No role'}</TableCell>
                  <TableCell>
                    <Badge variant={p.active ? 'booked' : 'cancelled'}>{p.active ? 'Active' : 'Deactivated'}</Badge>
                  </TableCell>
                  <TableCell>
                    {p.id === me.id ? (
                      <p className="text-right text-xs text-muted-foreground">You</p>
                    ) : (
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Make ${fullName(p)} ${ROLE_LABEL[otherRole(p)].toLowerCase()}`}
                          onClick={() => setChange({ kind: 'role', person: p })}
                        >
                          Make {ROLE_LABEL[otherRole(p)].toLowerCase()}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className={p.active ? 'text-destructive' : undefined}
                          aria-label={`${p.active ? 'Deactivate' : 'Reactivate'} ${fullName(p)}`}
                          onClick={() => setChange({ kind: 'active', person: p })}
                        >
                          {p.active ? 'Deactivate' : 'Reactivate'}
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {result && result.pageInfo.totalItems > 0 && <Pagination pageInfo={result.pageInfo} noun="staff" onPage={goTo} />}
      </Card>
      <ConfirmChangeDialog change={change} onClose={() => setChange(null)} />
    </>
  );
}

function ConfirmChangeDialog({ change, onClose }: { change: Change | null; onClose: () => void }) {
  const [setRole, { loading: savingRole }] = useMutation(SET_STAFF_ROLE);
  const [setActive, { loading: savingActive }] = useMutation(SET_STAFF_ACTIVE);
  const client = useApolloClient();
  if (!change) return null;

  const { person } = change;
  const name = fullName(person);
  const role = otherRole(person);
  const copy =
    change.kind === 'role'
      ? {
          title: `Make ${name} ${role === 'ADMIN' ? 'an admin' : 'a receptionist'}?`,
          body:
            role === 'ADMIN'
              ? 'Admins can change doctor schedules, see notifications and manage staff. If they are signed in, it takes effect within 5 minutes.'
              : 'They lose access to doctor schedules, notifications and staff. If they are signed in, it takes effect within 5 minutes.',
          action: `Make ${ROLE_LABEL[role].toLowerCase()}`,
          done: `${name} is now ${role === 'ADMIN' ? 'an admin' : 'a receptionist'}.`,
        }
      : person.active
        ? {
            title: `Deactivate ${name}?`,
            body: 'They are blocked straight away and can’t sign in. Their past work stays, and you can reactivate them later.',
            action: 'Deactivate',
            done: `${name} can no longer sign in.`,
          }
        : {
            title: `Reactivate ${name}?`,
            body: 'They can sign in again with their current password and role.',
            action: 'Reactivate',
            done: `${name} can sign in again.`,
          };

  const submit = async () => {
    try {
      if (change.kind === 'role') await setRole({ variables: { input: { staffId: person.id, role } } });
      else await setActive({ variables: { input: { staffId: person.id, active: !person.active } } });
      toast.success(copy.done);
    } catch (e) {
      toast.error(errorMessage(e));
      // If Keycloak failed halfway, the person may already be blocked. Show what was saved.
      void client.refetchQueries({ include: ['Staff'] });
    }
    onClose();
  };

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{copy.title}</AlertDialogTitle>
          <AlertDialogDescription>{copy.body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          {/* Focus starts here, so Enter never confirms by accident. */}
          <AlertDialogCancel autoFocus>Keep as is</AlertDialogCancel>
          <Button
            variant={change.kind === 'active' && person.active ? 'destructive' : 'default'}
            loading={savingRole || savingActive}
            onClick={submit}
          >
            {copy.action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
