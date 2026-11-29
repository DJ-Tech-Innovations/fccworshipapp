import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { NamePicker } from "@/components/auth/name-picker";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/constants";
import { getUsers } from "@/lib/db";

export const metadata: Metadata = { title: "Pick your name" };

async function Names({ params }: { params: Promise<{ role: string }> }) {
  await connection();
  const { role } = await params;
  if (!(ROLES as readonly string[]).includes(role)) notFound();
  const users = await getUsers(role as Role);
  return (
    <>
      <h2 className="text-center text-xl font-semibold">Hi, {ROLE_LABELS[role as Role]}! Who are you?</h2>
      <NamePicker users={users.map((u) => ({ id: u.id, name: u.name }))} />
    </>
  );
}

function NamesSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="mx-auto h-7 w-56 rounded-xl" />
      {Array.from({ length: 5 }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full rounded-2xl" />
      ))}
    </div>
  );
}

export default function NamePage({ params }: PageProps<"/login/[role]">) {
  return (
    <div className="rounded-3xl bg-card p-5 shadow-xl ring-1 ring-foreground/5 sm:p-6">
      <Link
        href="/login"
        className="mb-3 -ml-2 inline-flex min-h-11 items-center gap-1 rounded-xl px-2 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Change role
      </Link>
      <Suspense fallback={<NamesSkeleton />}>
        <Names params={params} />
      </Suspense>
    </div>
  );
}
