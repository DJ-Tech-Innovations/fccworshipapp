import type { Metadata } from "next";
import { RequirePermission } from "@/components/app/require-permission";
import { AdminView } from "@/components/views/admin-view";

export const metadata: Metadata = { title: "Admin" };

export default function AdminPage() {
  return (
    <RequirePermission permission="users:manage" redirectTo="/">
      <AdminView />
    </RequirePermission>
  );
}
