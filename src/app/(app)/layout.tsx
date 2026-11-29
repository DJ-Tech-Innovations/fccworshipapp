import { Suspense } from "react";
import { AppShell, AppShellSkeleton } from "@/components/app/app-shell";
import { SessionProvider } from "@/components/app/session-context";
import { requireUser } from "@/lib/auth/dal";

async function SessionGate({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <SessionProvider user={user}>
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
