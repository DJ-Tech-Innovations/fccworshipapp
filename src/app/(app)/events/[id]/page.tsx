import type { Metadata } from "next";
import { EventDetailView } from "@/components/views/event-detail-view";

export const metadata: Metadata = { title: "Service" };

/** The service id is read in the browser (useParams) so navigation stays instant. */
export default function EventPage() {
  return <EventDetailView />;
}
