import { z } from "zod";

/**
 * Server environment, validated lazily on first use so that `next build`
 * doesn't require production secrets for routes that never touch them.
 */
const optional = <T extends z.ZodTypeAny>(schema: T) => z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

const serverSchema = z.object({
  /** Option A (recommended): the Apps Script web app inside the sheet. */
  GOOGLE_SCRIPT_URL: optional(z.string().regex(/^https:\/\/script\.google\.com\/.+\/exec$/, "must be the Web app URL ending in /exec")),
  GOOGLE_SCRIPT_SECRET: optional(z.string().min(24, "use at least 24 random characters")),
  /** Option B: a Google Cloud service account. */
  GOOGLE_SHEETS_SPREADSHEET_ID: optional(z.string().min(10)),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: optional(z.string().email()),
  /** PEM private key; literal "\n" sequences are converted to newlines. */
  GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: optional(z.string().min(100)),
  SESSION_PASSWORD: z.string().min(32, "SESSION_PASSWORD must be at least 32 characters"),
  APP_URL: z.string().url().optional(),
  /** Phone reminders (Web Push). Generate with: npx web-push generate-vapid-keys */
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: optional(z.string().min(40)),
  VAPID_PRIVATE_KEY: optional(z.string().min(20)),
  /** Contact for push services: "mailto:you@example.com" or the app's https URL. Defaults to APP_URL. */
  VAPID_SUBJECT: optional(z.string().regex(/^(mailto:|https:\/\/)/, 'must start with "mailto:" or "https://"')),
  /** Vercel sends "Authorization: Bearer <CRON_SECRET>" to scheduled jobs. */
  CRON_SECRET: optional(z.string().min(16)),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cached: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment — ${issues}`);
  }
  cached = {
    ...parsed.data,
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: parsed.data.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY?.replace(/\\n/g, "\n"),
  };
  return cached;
}
