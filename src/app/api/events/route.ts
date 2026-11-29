import { getEvents } from "@/lib/db";
import { withUser } from "@/lib/api";
import { todayManila } from "@/lib/time";

export const GET = withUser(async () => {
  const { events, fetchedAt } = await getEvents();
  return { events, fetchedAt, today: todayManila() };
});
