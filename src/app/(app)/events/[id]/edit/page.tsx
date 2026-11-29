import type { Metadata } from "next";
import { LineupEditorView } from "@/components/views/lineup-editor-view";

export const metadata: Metadata = { title: "Edit lineup" };

/** The service id is read in the browser (useParams) so navigation stays instant. */
export default function EditLineupPage() {
  return <LineupEditorView />;
}
