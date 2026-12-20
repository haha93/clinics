import { Bell, CalendarClock, CalendarPlus, IdCard, LogOut, Stethoscope, UserPlus, Users } from 'lucide-react';
import { NavLink, Outlet } from 'react-router';
import { useSession } from '@/auth/session';
import { Button } from '@/components/ui/button';
import { zoneAbbreviation } from '@/lib/dates';
import { cn } from '@/lib/utils';

const link = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
    isActive ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
  );

export function AppShell() {
  const { me, clinic, isAdmin, auth } = useSession();
  const initials = `${me.firstName[0] ?? ''}${me.lastName[0] ?? ''}`;
  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col gap-6 border-b bg-sidebar p-4 md:w-60 md:border-r md:border-b-0">
        <div className="flex items-center gap-2 px-1 text-base font-semibold">
          <span className="grid size-7 place-items-center rounded-md bg-primary text-primary-foreground">
            <Stethoscope className="size-4" aria-hidden="true" />
          </span>
          Clinic Desk
        </div>
        <nav aria-label="Main" className="grid gap-1">
          <NavLink to="/appointments" end className={link}>
            <CalendarClock className="size-4" aria-hidden="true" /> Appointments
          </NavLink>
          <NavLink to="/appointments/book" className={link}>
            <CalendarPlus className="size-4" aria-hidden="true" /> Book appointment
          </NavLink>
          <NavLink to="/patients" end className={link}>
            <Users className="size-4" aria-hidden="true" /> Patients
          </NavLink>
          <NavLink to="/patients/new" className={link}>
            <UserPlus className="size-4" aria-hidden="true" /> Register patient
          </NavLink>
          {isAdmin && (
            <>
              <p className="mt-4 px-2.5 text-xs font-medium text-muted-foreground">Admin</p>
              <NavLink to="/admin/schedules" className={link}>
                <CalendarClock className="size-4" aria-hidden="true" /> Doctor schedules
              </NavLink>
              <NavLink to="/admin/notifications" className={link}>
                <Bell className="size-4" aria-hidden="true" /> Notifications
              </NavLink>
              <NavLink to="/admin/staff" className={link}>
                <IdCard className="size-4" aria-hidden="true" /> Staff
              </NavLink>
            </>
          )}
        </nav>
        <div className="mt-auto grid gap-3">
          <p className="px-1 text-xs text-muted-foreground">
            Clinic time: {clinic.timeZone} ({zoneAbbreviation(clinic.timeZone)})
          </p>
          {auth.mock && (
            <label className="grid gap-1 px-1 text-xs text-muted-foreground">
              Mock API · role
              <select
                className="h-8 rounded-md border bg-background px-2 text-sm text-foreground"
                value={auth.mock.role}
                onChange={(e) => auth.mock?.setRole(e.target.value as 'ADMIN' | 'RECEPTIONIST')}
              >
                <option value="RECEPTIONIST">Receptionist</option>
                <option value="ADMIN">Admin</option>
              </select>
            </label>
          )}
          <div className="flex items-center gap-2 border-t pt-3">
            <span className="grid size-8 place-items-center rounded-full bg-muted text-xs font-semibold" aria-hidden="true">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">
                {me.firstName} {me.lastName}
              </p>
              <p className="truncate text-xs text-muted-foreground">{isAdmin ? 'Admin' : 'Receptionist'}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => auth.logout()}>
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-6 md:p-8">
        <div className="mx-auto grid max-w-6xl gap-6">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
