import { useQuery } from '@apollo/client/react';
import type { NotificationType } from '@clinic/contracts';
import { useSearchParams } from 'react-router';
import { useSession } from '@/auth/session';
import { PageHeader } from '@/components/PageHeader';
import { Pagination } from '@/components/Pagination';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { NOTIFICATIONS_QUERY } from '@/graphql/operations';
import { formatStamp } from '@/lib/dates';
import { errorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';

const TYPES: { value: NotificationType | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'APPOINTMENT_BOOKED', label: 'Booked' },
  { value: 'APPOINTMENT_RESCHEDULED', label: 'Rescheduled' },
  { value: 'APPOINTMENT_CANCELLED', label: 'Cancelled' },
];

const BADGE: Record<NotificationType, { label: string; variant: 'booked' | 'rescheduled' | 'cancelled' }> = {
  APPOINTMENT_BOOKED: { label: 'Booked', variant: 'booked' },
  APPOINTMENT_RESCHEDULED: { label: 'Rescheduled', variant: 'rescheduled' },
  APPOINTMENT_CANCELLED: { label: 'Cancelled', variant: 'cancelled' },
};

export function NotificationsPage() {
  const { clinic } = useSession();
  const [params, setParams] = useSearchParams();
  const type = (params.get('type') as NotificationType | null) ?? '';
  const page = Number(params.get('page') ?? '1') || 1;
  const { data, previousData, error, loading } = useQuery(NOTIFICATIONS_QUERY, {
    variables: { type: type || null, page, pageSize: 10 },
    fetchPolicy: 'cache-and-network',
  });
  const result = (data ?? previousData)?.notifications;

  return (
    <>
      <PageHeader title="Notifications" description="One record per booking, reschedule and cancellation event." />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Type" className="inline-flex rounded-md border p-0.5">
          {TYPES.map((t) => (
            <button
              key={t.label}
              type="button"
              aria-pressed={type === t.value}
              onClick={() => setParams(t.value ? { type: t.value } : {})}
              className={cn(
                'rounded-sm px-3 py-1 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                type === t.value ? 'bg-muted font-medium' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">Records only. No email or SMS is sent in this version.</p>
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
                <TableHead>Type</TableHead>
                <TableHead>Message</TableHead>
                <TableHead>Appointment</TableHead>
                <TableHead>Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result?.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                    No notifications yet.
                  </TableCell>
                </TableRow>
              )}
              {result?.items.map((n) => (
                <TableRow key={n.id}>
                  <TableCell>
                    <Badge variant={BADGE[n.type].variant}>{BADGE[n.type].label}</Badge>
                  </TableCell>
                  <TableCell className="max-w-xl">{n.message}</TableCell>
                  <TableCell className="font-semibold tabular">{n.appointmentCode}</TableCell>
                  <TableCell className="whitespace-nowrap tabular">{formatStamp(n.createdAt, clinic.timeZone)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {result && result.pageInfo.totalItems > 0 && (
          <Pagination
            pageInfo={result.pageInfo}
            noun="notifications"
            note="newest first"
            onPage={(n) => setParams({ ...(type ? { type } : {}), page: String(n) })}
          />
        )}
      </Card>
    </>
  );
}
