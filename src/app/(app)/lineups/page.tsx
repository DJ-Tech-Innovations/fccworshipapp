import type { Metadata } from "next";
import { LineupsView } from "@/components/views/lineups-view";

export const metadata: Metadata = { title: "Lineups" };

export default function LineupsPage() {
  return <LineupsView />;
}
