import type { sheets_v4 } from "googleapis";
import { serverEnv } from "../env";

/**
 * The few Google Sheets operations the repository needs. Two interchangeable
 * connections implement them:
 *  - Apps Script web app inside the sheet (google-apps-script/Code.gs) —
 *    used when GOOGLE_SCRIPT_URL + GOOGLE_SCRIPT_SECRET are set. No Google
 *    Cloud project needed.
 *  - Service account via the official `googleapis` client — used otherwise.
 * Both take and return the Sheets API v4 shapes, so callers don't care which.
 */
export interface SheetsTransport {
  get(params: { ranges?: string[]; fields: string }): Promise<sheets_v4.Schema$Spreadsheet>;
  valuesBatchGet(params: {
    ranges: string[];
    valueRenderOption: "FORMATTED_VALUE" | "UNFORMATTED_VALUE" | "FORMULA";
  }): Promise<sheets_v4.Schema$BatchGetValuesResponse>;
  /** Always RAW: user text is never interpreted as a formula. */
  valuesBatchUpdate(data: sheets_v4.Schema$ValueRange[]): Promise<void>;
  /** Always RAW + INSERT_ROWS. */
  valuesAppend(range: string, values: unknown[][]): Promise<void>;
  batchUpdate(requests: sheets_v4.Schema$Request[]): Promise<sheets_v4.Schema$BatchUpdateSpreadsheetResponse>;
}

/** A connection problem with a message that tells the admin what to fix. */
export class SheetsConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SheetsConnectionError";
  }
}

/* ───────────────────────── Apps Script web app ───────────────────────── */

const SCRIPT_ERRORS: Record<string, string> = {
  unauthorized:
    "The secret doesn't match. SECRET at the top of the Apps Script must be exactly GOOGLE_SCRIPT_SECRET. After changing the script, deploy a new version.",
  "secret-not-set": "SECRET is still the placeholder in the Apps Script. Paste your GOOGLE_SCRIPT_SECRET there, then deploy a new version.",
  "unknown-action": "The deployed Apps Script is out of date. Paste the current google-apps-script/Code.gs and deploy a new version.",
  // Only version 1 of Code.gs could reply this; newer versions don't need any extra service.
  "sheets-service-missing":
    'The deployed Apps Script is an old version. Paste the latest google-apps-script/Code.gs, run "authorize" once, then Deploy → Manage deployments → ✏️ → New version → Deploy.',
};

function scriptTransport(url: string, secret: string): SheetsTransport {
  async function call<T>(action: string, payload: object = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        // text/plain: Apps Script reads the body itself, and Google redirects the reply.
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ secret, action, ...payload }),
        cache: "no-store",
        signal: AbortSignal.timeout(45_000),
      });
    } catch {
      throw new SheetsConnectionError("Couldn't reach Google. Check the internet connection and GOOGLE_SCRIPT_URL.");
    }
    const body = await res.text();
    let reply: { ok?: boolean; error?: string; data?: T } | undefined;
    try {
      reply = JSON.parse(body);
    } catch {
      // Google answered with a web page (sign-in, error or "not found") instead of the script's reply.
    }
    if (!reply || typeof reply.ok !== "boolean") {
      throw new SheetsConnectionError(
        res.status === 404
          ? "GOOGLE_SCRIPT_URL doesn't point to a deployed web app. Copy the Web app URL again from Deploy → Manage deployments."
          : 'Google refused access to the script (it is not open to "Anyone"). In Apps Script open Deploy → Manage deployments, click the pencil, set "Who has access" to Anyone, and deploy.',
      );
    }
    if (!reply.ok) {
      const known = reply.error
        ? (SCRIPT_ERRORS[reply.error] ?? (reply.error.startsWith("Unsupported change") ? SCRIPT_ERRORS["unknown-action"] : undefined))
        : undefined;
      throw new SheetsConnectionError(known ?? `The Apps Script reported an error: ${reply.error ?? "unknown"}`);
    }
    return reply.data as T;
  }

  return {
    get: (p) => call("get", p),
    valuesBatchGet: (p) => call("valuesBatchGet", p),
    valuesBatchUpdate: async (data) => {
      await call("valuesBatchUpdate", { data });
    },
    valuesAppend: async (range, values) => {
      await call("valuesAppend", { range, values });
    },
    batchUpdate: (requests) => call("batchUpdate", { requests }),
  };
}

/* ─────────────────────────── Service account ─────────────────────────── */

async function serviceAccountTransport(email: string, key: string, spreadsheetId: string): Promise<SheetsTransport> {
  const { google } = await import("googleapis");
  const auth = new google.auth.JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
  const api = google.sheets({ version: "v4", auth });
  return {
    get: async ({ ranges, fields }) => (await api.spreadsheets.get({ spreadsheetId, ranges, fields })).data,
    valuesBatchGet: async ({ ranges, valueRenderOption }) =>
      (await api.spreadsheets.values.batchGet({ spreadsheetId, ranges, valueRenderOption, majorDimension: "ROWS" })).data,
    valuesBatchUpdate: async (data) => {
      await api.spreadsheets.values.batchUpdate({ spreadsheetId, requestBody: { valueInputOption: "RAW", data } });
    },
    valuesAppend: async (range, values) => {
      await api.spreadsheets.values.append({
        spreadsheetId,
        range,
        valueInputOption: "RAW",
        insertDataOption: "INSERT_ROWS",
        requestBody: { values },
      });
    },
    batchUpdate: async (requests) => (await api.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } })).data,
  };
}

let transport: Promise<SheetsTransport> | null = null;

export function sheetsTransport(): Promise<SheetsTransport> {
  if (transport) return transport;
  const env = serverEnv();
  if (env.GOOGLE_SCRIPT_URL && env.GOOGLE_SCRIPT_SECRET) {
    transport = Promise.resolve(scriptTransport(env.GOOGLE_SCRIPT_URL, env.GOOGLE_SCRIPT_SECRET));
  } else if (env.GOOGLE_SERVICE_ACCOUNT_EMAIL && env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY && env.GOOGLE_SHEETS_SPREADSHEET_ID) {
    transport = serviceAccountTransport(
      env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
      env.GOOGLE_SHEETS_SPREADSHEET_ID,
    );
  } else {
    throw new SheetsConnectionError("Google Sheets isn't connected. Set GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET (see README).");
  }
  return transport;
}
