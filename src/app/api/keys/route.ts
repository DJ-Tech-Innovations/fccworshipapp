import { getKeyOptions } from "@/lib/db";
import { withUser } from "@/lib/api";

export const GET = withUser(async () => ({ keys: await getKeyOptions() }));
