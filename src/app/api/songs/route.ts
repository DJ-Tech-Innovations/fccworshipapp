import { getSongs } from "@/lib/db";
import { withUser } from "@/lib/api";

export const GET = withUser(async () => ({ songs: await getSongs() }));
