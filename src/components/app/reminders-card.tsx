"use client";

import { BellOff, BellRing, Loader2, Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { removePushSubscriptionAction, savePushSubscriptionAction, testPushAction } from "@/app/actions/push";
import { Panel } from "@/components/app/bits";
import { Switch } from "@/components/ui/switch";
import { deviceLabel, getPushStatus, getSubscription, type PushStatus, subscribe, unsubscribe } from "@/lib/push-client";

function saveOnServer(sub: PushSubscription) {
  const json = sub.toJSON();
  return savePushSubscriptionAction({ endpoint: json.endpoint, keys: json.keys, device: deviceLabel() });
}

export function RemindersCard() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const s = await getPushStatus();
      if (cancelled) return;
      setStatus(s);
      // Keep the server's copy current (e.g. after the browser renewed the subscription).
      if (s === "on" && navigator.onLine) {
        const sub = await getSubscription();
        if (sub) void saveOnServer(sub);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggle = (on: boolean) =>
    start(async () => {
      setError(null);
      if (!navigator.onLine) return void setError("Connect to the internet to change reminders.");
      try {
        if (on) {
          const sub = await subscribe();
          const res = await saveOnServer(sub);
          if (!res.ok) {
            await sub.unsubscribe().catch(() => false);
            throw new Error(res.error);
          }
          setStatus("on");
          toast.success("Reminders are on for this phone");
        } else {
          const endpoint = await unsubscribe();
          if (endpoint) await removePushSubscriptionAction({ endpoint });
          setStatus("off");
          toast.success("Reminders are off for this phone");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
        setStatus(await getPushStatus());
      }
    });

  const test = () =>
    start(async () => {
      setError(null);
      const sub = await getSubscription();
      if (!sub) return void setStatus("off");
      const res = await testPushAction({ endpoint: sub.endpoint });
      if (!res.ok) setError(res.error);
      else toast.success("Test sent. It should appear in a few seconds.");
    });

  const on = status === "on";
  const canToggle = status === "on" || status === "off";

  return (
    <Panel>
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cream text-cream-foreground">
          {status === "denied" ? <BellOff className="size-5" aria-hidden /> : <BellRing className="size-5" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Service reminders</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            A notification the evening before (7 PM) and the morning of (6 AM) each service. Not sent if you said you can&apos;t make it.
          </p>
        </div>
        {canToggle && (
          <div className="flex min-h-11 shrink-0 items-center">
            {pending ? (
              <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Updating" />
            ) : (
              <Switch checked={on} onCheckedChange={toggle} aria-label="Service reminders on this phone" />
            )}
          </div>
        )}
      </div>

      {status === null && <div className="mt-3 h-5 w-40 animate-pulse rounded bg-muted" aria-hidden />}

      {status === "ios-install" && (
        <div className="mt-4 rounded-2xl bg-muted/60 p-4 text-sm">
          <p className="font-medium">On iPhone, add the app to your Home Screen first</p>
          <ol className="mt-2 space-y-2 text-muted-foreground">
            <li className="flex items-center gap-2">
              <span className="w-4 shrink-0 font-semibold text-foreground tabular-nums">1</span>
              Tap <Share className="size-4 shrink-0 text-foreground" aria-label="Share" /> in Safari
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 shrink-0 font-semibold text-foreground tabular-nums">2</span>
              Choose <SquarePlus className="size-4 shrink-0 text-foreground" aria-hidden /> Add to Home Screen
            </li>
            <li className="flex items-center gap-2">
              <span className="w-4 shrink-0 font-semibold text-foreground tabular-nums">3</span>
              Open the app from your Home Screen and turn reminders on here
            </li>
          </ol>
        </div>
      )}
      {status === "denied" && (
        <p className="mt-4 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
          Notifications are blocked for this app. Allow them in your phone&apos;s settings (Notifications → P&amp;W Lineup), then come back
          here.
        </p>
      )}
      {status === "unsupported" && (
        <p className="mt-4 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
          This browser can&apos;t show notifications. Try Chrome on Android or a computer, or Safari on iPhone (iOS 16.4 or later).
        </p>
      )}
      {status === "no-worker" && (
        <p className="mt-4 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">
          Reminders work in the installed app. Reload this page once, or open the app from your Home Screen.
        </p>
      )}
      {status === "not-configured" && (
        <p className="mt-4 rounded-2xl bg-muted/60 p-4 text-sm text-muted-foreground">Reminders aren&apos;t set up yet. Ask an admin.</p>
      )}

      {on && (
        <button
          type="button"
          onClick={test}
          disabled={pending}
          className="mt-3 inline-flex min-h-11 items-center rounded-xl px-1 text-sm font-semibold text-gold-text underline-offset-4 hover:underline disabled:opacity-50"
        >
          Send a test notification
        </button>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </Panel>
  );
}
