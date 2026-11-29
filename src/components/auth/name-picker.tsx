"use client";

import { Delete, KeyRound, Loader2, UserRound } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { login } from "@/app/actions/auth";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface PickerUser {
  id: string;
  name: string;
}

const PIN_MAX = 6;

export function NamePicker({ users }: { users: PickerUser[] }) {
  const [selected, setSelected] = useState<PickerUser | null>(null);
  const [filter, setFilter] = useState("");
  const shown = filter ? users.filter((u) => u.name.toLowerCase().includes(filter.toLowerCase())) : users;

  if (users.length === 0) {
    return (
      <div className="mt-6 rounded-2xl bg-muted p-6 text-center">
        <UserRound className="mx-auto size-8 text-muted-foreground" aria-hidden />
        <p className="mt-2 font-medium">No one here yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Ask an admin to add you to the team.</p>
      </div>
    );
  }

  return (
    <>
      {users.length > 8 && (
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search your name"
          className="mt-4 h-12 rounded-2xl text-base"
          aria-label="Search your name"
        />
      )}
      <ul className="mt-4 grid gap-2">
        {shown.map((u) => (
          <li key={u.id}>
            <button
              type="button"
              onClick={() => setSelected(u)}
              className="flex min-h-14 w-full items-center gap-3 rounded-2xl border bg-background/60 px-4 text-left text-base font-medium transition hover:border-gold hover:bg-cream/60 active:scale-[0.99] dark:hover:bg-cream/30"
            >
              <span className="flex size-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground">
                {u.name.slice(0, 1).toUpperCase()}
              </span>
              {u.name}
            </button>
          </li>
        ))}
      </ul>
      <PinDialog key={selected?.id ?? "none"} user={selected} onClose={() => setSelected(null)} />
    </>
  );
}

function PinDialog({ user, onClose }: { user: PickerUser | null; onClose: () => void }) {
  const [pin, setPin] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const passwordRef = useRef<HTMLInputElement>(null);

  const submit = (secret: string) => {
    if (!user || pending) return;
    setError(null);
    startTransition(async () => {
      const res = await login({ userId: user.id, secret });
      // On success the action redirects; we only get here on failure.
      if (res && !res.ok) {
        setError(res.error);
        setPin("");
      }
    });
  };

  const press = (d: string) => {
    if (pending) return;
    setError(null);
    setPin((p) => (p.length < PIN_MAX ? p + d : p));
  };

  useEffect(() => {
    if (usePassword || !user) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      else if (e.key === "Backspace") setPin((p) => p.slice(0, -1));
      else if (e.key === "Enter" && pin.length >= 4) submit(pin);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <Dialog open={Boolean(user)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="rounded-3xl p-6 sm:max-w-sm">
        <DialogHeader className="text-center">
          <DialogTitle className="text-center text-xl">Hi, {user?.name}</DialogTitle>
          <DialogDescription className="text-center">{usePassword ? "Enter your password" : "Enter your 4–6 digit PIN"}</DialogDescription>
        </DialogHeader>

        {usePassword ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit(passwordRef.current?.value ?? "");
            }}
          >
            <Input
              ref={passwordRef}
              type="password"
              autoComplete="current-password"
              autoFocus
              className="h-12 rounded-2xl text-base"
              aria-label="Password"
            />
            <button
              type="submit"
              disabled={pending}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary font-semibold text-primary-foreground disabled:opacity-60"
            >
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />} Sign in
            </button>
          </form>
        ) : (
          <>
            <div className="flex justify-center gap-3 py-2" aria-live="polite" aria-label={`${pin.length} digits entered`}>
              {Array.from({ length: Math.max(4, Math.min(PIN_MAX, pin.length + (pin.length < PIN_MAX ? 1 : 0))) }, (_, i) => (
                <span
                  key={i}
                  className={cn(
                    "size-4 rounded-full border-2 border-primary/50 transition",
                    i < pin.length && "scale-110 border-primary bg-primary",
                    error && "border-destructive",
                  )}
                />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <PadButton key={d} onClick={() => press(d)} disabled={pending}>
                  {d}
                </PadButton>
              ))}
              <PadButton onClick={() => setPin((p) => p.slice(0, -1))} disabled={pending} aria-label="Delete digit">
                <Delete className="size-6" aria-hidden />
              </PadButton>
              <PadButton onClick={() => press("0")} disabled={pending}>
                0
              </PadButton>
              <PadButton
                onClick={() => submit(pin)}
                disabled={pending || pin.length < 4}
                className="bg-primary text-primary-foreground hover:bg-primary/90"
                aria-label="Sign in"
              >
                {pending ? <Loader2 className="size-6 animate-spin" aria-hidden /> : "Go"}
              </PadButton>
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-center text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <p className="text-center text-xs text-muted-foreground">You&apos;ll stay signed in on this device until you sign out.</p>
        <button
          type="button"
          onClick={() => {
            setUsePassword((v) => !v);
            setError(null);
          }}
          className="mx-auto inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <KeyRound className="size-4" aria-hidden />
          {usePassword ? "Use PIN instead" : "Use a password instead"}
        </button>
      </DialogContent>
    </Dialog>
  );
}

function PadButton({ className, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-16 items-center justify-center rounded-2xl bg-secondary text-2xl font-semibold text-secondary-foreground transition hover:bg-secondary/70 active:scale-95 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}
