"use server";

import { z } from "zod";
import { type ActionResult, runAction } from "@/lib/action-result";
import { authorize } from "@/lib/auth/dal";
import { ForbiddenError } from "@/lib/auth/permissions";
import { listSubscriptions, removeSubscriptions, saveSubscription } from "@/lib/db";
import { PushNotConfiguredError, pushConfigured, sendPush } from "@/lib/push";

const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .url()
    .max(2000)
    .refine((u) => u.startsWith("https://"), "Invalid push endpoint"),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
  device: z.string().max(120).default(""),
});

/** Turns reminders on for this phone (or refreshes its saved details). */
export async function savePushSubscriptionAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    const user = await authorize();
    if (!pushConfigured()) throw new ForbiddenError(new PushNotConfiguredError().message);
    const { endpoint, keys, device } = subscriptionSchema.parse(input);
    await saveSubscription({ userId: user.id, endpoint, p256dh: keys.p256dh, auth: keys.auth, device });
    return undefined;
  });
}

/** Turns reminders off for this phone. */
export async function removePushSubscriptionAction(input: unknown): Promise<ActionResult<undefined>> {
  return runAction(async () => {
    const user = await authorize();
    const { endpoint } = z.object({ endpoint: z.string().max(2000) }).parse(input);
    await removeSubscriptions([endpoint], user.id);
    return undefined;
  });
}

/** Sends a test notification to this phone. */
export async function testPushAction(input: unknown): Promise<ActionResult<{ sent: number }>> {
  return runAction(async () => {
    const user = await authorize();
    const { endpoint } = z.object({ endpoint: z.string().max(2000) }).parse(input);
    const mine = (await listSubscriptions()).filter((s) => s.userId === user.id && s.endpoint === endpoint);
    if (mine.length === 0) throw new ForbiddenError("This phone isn't set up for reminders. Turn reminders off and on again.");
    const r = await sendPush(mine, {
      title: "Reminders are on",
      body: "You'll get a reminder the evening before and the morning of each service.",
      url: "/",
      tag: "test",
    });
    if (r.gone.length) await removeSubscriptions(r.gone);
    if (r.sent === 0) throw new ForbiddenError("The notification couldn't be delivered. Turn reminders off and on again.");
    return { sent: r.sent };
  });
}
