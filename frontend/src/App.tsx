import { ApolloProvider } from '@apollo/client/react';
import type { ApolloClient } from '@apollo/client';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { Toaster } from 'sonner';
import type { AuthSession } from '@/auth/auth';
import { SessionProvider, useSession } from '@/auth/session';
import { AppShell } from '@/components/AppShell';
import { AddStaffPage } from '@/pages/AddStaffPage';
import { AppointmentsPage } from '@/pages/AppointmentsPage';
import { BookAppointmentPage } from '@/pages/BookAppointmentPage';
import { DoctorSchedulesPage } from '@/pages/DoctorSchedulesPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { PatientsPage } from '@/pages/PatientsPage';
import { RegisterPatientPage } from '@/pages/RegisterPatientPage';
import { StaffPage } from '@/pages/StaffPage';

/** Hides admin screens from other roles. The API enforces the same rule on every call. */
function AdminOnly({ children }: { children: ReactNode }) {
  const { isAdmin } = useSession();
  if (!isAdmin) {
    return (
      <div className="grid gap-2" role="alert">
        <h1 className="text-2xl font-semibold">Admins only</h1>
        <p className="text-muted-foreground">Your role can’t open this page. Ask a clinic admin if you need access.</p>
      </div>
    );
  }
  return children;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Navigate to="/appointments" replace />} />
        <Route path="appointments" element={<AppointmentsPage />} />
        <Route path="appointments/book" element={<BookAppointmentPage />} />
        <Route path="patients" element={<PatientsPage />} />
        <Route path="patients/new" element={<RegisterPatientPage />} />
        <Route
          path="admin/schedules"
          element={
            <AdminOnly>
              <DoctorSchedulesPage />
            </AdminOnly>
          }
        />
        <Route
          path="admin/notifications"
          element={
            <AdminOnly>
              <NotificationsPage />
            </AdminOnly>
          }
        />
        <Route
          path="admin/staff"
          element={
            <AdminOnly>
              <StaffPage />
            </AdminOnly>
          }
        />
        <Route
          path="admin/staff/new"
          element={
            <AdminOnly>
              <AddStaffPage />
            </AdminOnly>
          }
        />
        <Route path="*" element={<p className="text-muted-foreground">Page not found.</p>} />
      </Route>
    </Routes>
  );
}

export function App({ client, auth }: { client: ApolloClient; auth: AuthSession }) {
  return (
    <ApolloProvider client={client}>
      <SessionProvider auth={auth}>
        <AppRoutes />
      </SessionProvider>
      <Toaster position="bottom-right" richColors closeButton />
    </ApolloProvider>
  );
}
