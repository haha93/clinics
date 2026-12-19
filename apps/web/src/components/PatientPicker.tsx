import { useQuery } from '@apollo/client/react';
import type { Patient } from '@clinic/contracts';
import { Search } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PATIENTS_QUERY } from '@/graphql/operations';
import { formatLocalDate } from '@/lib/dates';

type PatientLite = Pick<Patient, 'id' | 'patientCode' | 'firstName' | 'lastName' | 'dateOfBirth'>;

/** Search by name or patient ID, then pick one. */
export function PatientPicker({ value, onChange }: { value: PatientLite | null; onChange: (p: PatientLite | null) => void }) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const listId = useId();

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);

  const { data, loading } = useQuery(PATIENTS_QUERY, {
    variables: { search, page: 1, pageSize: 6 },
    skip: !!value || search.length === 0,
    fetchPolicy: 'cache-and-network',
  });

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2">
        <span>
          <span className="font-medium">
            {value.firstName} {value.lastName}
          </span>{' '}
          <span className="text-muted-foreground tabular">· {value.patientCode}</span>
        </span>
        <Button type="button" variant="link" size="sm" onClick={() => onChange(null)}>
          Change
        </Button>
      </div>
    );
  }

  const results = search ? (data?.patients.items ?? []) : [];
  return (
    <div className="grid gap-2">
      <div className="relative">
        <Search className="absolute top-2.5 left-3 size-4 text-muted-foreground" aria-hidden="true" />
        <Input
          type="search"
          aria-label="Search patient"
          aria-controls={listId}
          placeholder="Search by name or patient ID"
          className="pl-9"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      <ul id={listId} aria-label="Matching patients" className="grid gap-1">
        {loading && <li className="text-xs text-muted-foreground">Searching…</li>}
        {!loading && search && results.length === 0 && <li className="text-xs text-muted-foreground">No patients match “{search}”.</li>}
        {results.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => onChange(p)}
              className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/40 outline-none"
            >
              <span>
                {p.firstName} {p.lastName} <span className="text-muted-foreground tabular">· {p.patientCode}</span>
              </span>
              <span className="text-xs text-muted-foreground tabular">{formatLocalDate(p.dateOfBirth)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
