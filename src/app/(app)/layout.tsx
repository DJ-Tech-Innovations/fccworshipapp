import { Suspense } from "react";
import { AppShell, AppShellSkeleton } from "@/components/app/app-shell";
import { SessionProvider } from "@/components/app/session-context";
import { requireUser } from "@/lib/auth/dal";
import { getRoles } from "@/lib/db";

async function SessionGate({ children }: { children: React.ReactNode }) {
  const [user, roles] = await Promise.all([requireUser(), getRoles()]);
  return (
    <SessionProvider user={user} roles={roles}>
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
