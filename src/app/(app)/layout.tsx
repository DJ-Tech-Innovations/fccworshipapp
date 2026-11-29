import { Suspense } from "react";
import { AppShell, AppShellSkeleton } from "@/components/app/app-shell";
import { SessionProvider } from "@/components/app/session-context";
import { requireUser } from "@/lib/auth/dal";
import { getRoles, getServiceTypes } from "@/lib/db";

async function SessionGate({ children }: { children: React.ReactNode }) {
  const [user, roles, serviceTypes] = await Promise.all([requireUser(), getRoles(), getServiceTypes()]);
  return (
    <SessionProvider user={user} roles={roles} serviceTypes={serviceTypes}>
      <AppShell>{children}</AppShell>
    </SessionProvider>
  );
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<AppShellSkeleton />}>
      <SessionGate>{children}</SessionGate>
    </Suspense>
  );
}
