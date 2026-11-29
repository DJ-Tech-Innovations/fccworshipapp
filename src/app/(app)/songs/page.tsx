import type { Metadata } from "next";
import { SongsView } from "@/components/views/songs-view";

export const metadata: Metadata = { title: "Song history" };

export default function SongsPage() {
  return <SongsView />;
}
