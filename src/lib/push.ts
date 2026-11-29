import "server-only";
import webpush from "web-push";
import { serverEnv } from "./env";
import type { PushPayload, StoredSubscription } from "./reminders";

export class PushNotConfiguredError extends Error {
  constructor() {
    super("Phone reminders aren't set up on the server yet (VAPID keys missing). See README → Phone reminders.");
    this.name = "PushNotConfiguredError";
  }
}

let configured = false;

function configure() {
  if (configured) return;
  const env = serverEnv();
  const publicKey = env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = env.VAPID_PRIVATE_KEY;
  const subject = env.VAPID_SUBJECT ?? env.APP_URL;
  if (!publicKey || !privateKey || !subject) throw new PushNotConfiguredError();
  webpush.setVapidDetails(subject, publicKey, privateKey);
  configured = true;
}

export function pushConfigured(): boolean {
  try {
    configure();
    return true;
  } catch {
    return false;
  }
}

export interface SendResult {
  sent: number;
  failed: number;
  /** Endpoints the push service says no longer exist; remove them. */
  gone: string[];
}

/** Sends one notification to many phones, a few at a time. */
export async function sendPush(subscriptions: StoredSubscription[], payload: PushPayload): Promise<SendResult> {
  configure();
  const body = JSON.stringify(payload);
  const result: SendResult = { sent: 0, failed: 0, gone: [] };
  const queue = [...subscriptions];
  const worker = async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          // Keep for up to 12h if the phone is off; deliver promptly.
          { TTL: 12 * 60 * 60, urgency: "high", topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) },
        );
        result.sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) result.gone.push(s.endpoint);
        else {
          result.failed++;
          console.warn("[push] send failed:", status ?? (err instanceof Error ? err.message : err));
        }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, queue.length) }, worker));
  return result;
}
