import type { Metadata } from "next";
import { RequirePermission } from "@/components/app/require-permission";
import { NewEventView } from "@/components/views/new-event-view";

export const metadata: Metadata = { title: "New service" };

export default function NewEventPage() {
  return (
    <RequirePermission permission="event:create" redirectTo="/lineups">
      <NewEventView />
    </RequirePermission>
  );
}
