import { useQuery } from '@apollo/client/react';
import { Search, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PATIENTS_QUERY } from '@/graphql/operations';
import { formatLocalDate } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { formatPhone } from '@/lib/validation';

const PAGE_SIZE = 10;

export function PatientsPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const [text, setText] = useState(search);

  // Search runs 300 ms after typing stops, and goes back to page 1.
  useEffect(() => {
    if (text.trim() === search) return;
    const t = setTimeout(() => {
      setParams((p) => {
        const next = new URLSearchParams(p);
        if (text.trim()) next.set('q', text.trim());
        else next.delete('q');
        next.delete('page');
        return next;
      });
    }, 300);
    return () => clearTimeout(t);
  }, [text, search, setParams]);

  const { data, previousData, loading, error } = useQuery(PATIENTS_QUERY, {
    variables: { search: search || null, page, pageSize: PAGE_SIZE },
    // Shows patients registered since this list was last open.
    fetchPolicy: 'cache-and-network',
  });
  const result = (data ?? previousData)?.patients;

  const goTo = (n: number) =>
    setParams((p) => {
      const next = new URLSearchParams(p);
      next.set('page', String(n));
      return next;
    });

  return (
    <>
      <PageHeader
        title="Patients"
        description={
          result && search ? `${result.pageInfo.totalItems} patients match “${search}”.` : 'Everyone registered at the clinic.'
        }
        actions={
          <Button asChild>
            <Link to="/patients/new">
              <UserPlus /> Register patient
            </Link>
          </Button>
        }
      />
      <div className="grid max-w-md gap-1.5">
        <div className="relative">
          <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true" />
          <Input
            type="search"
            aria-label="Search patients"
            placeholder="Search by name or patient ID"
            className="pl-9"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <p className="text-xs text-muted-foreground">Searches first and last name, case-insensitive.</p>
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
                <TableHead>Patient ID</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Date of birth</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Mobile</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!result && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    Loading patients…
                  </TableCell>
                </TableRow>
              )}
              {result?.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    {search ? `No patients match “${search}”.` : 'No patients yet.'}
                  </TableCell>
                </TableRow>
              )}
              {result?.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-semibold tabular">{p.patientCode}</TableCell>
                  <TableCell>
                    {p.firstName} {p.lastName}
                  </TableCell>
                  <TableCell className="tabular">{formatLocalDate(p.dateOfBirth)}</TableCell>
                  <TableCell>{p.email}</TableCell>
                  <TableCell className="tabular">{formatPhone(p.phone)}</TableCell>
                  <TableCell className="text-right">
                    <Button asChild variant="outline" size="sm">
                      <Link to={`/appointments/book?patientId=${p.id}`} aria-label={`Book for ${p.firstName} ${p.lastName}`}>
                        Book
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {result && result.pageInfo.totalItems > 0 && <Pagination pageInfo={result.pageInfo} noun="patients" onPage={goTo} />}
      </Card>
    </>
  );
}
