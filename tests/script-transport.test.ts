import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const URL = "https://script.google.com/macros/s/abc/exec";

async function loadTransport() {
  vi.resetModules();
  const mod = await import("@/lib/db/client");
  return { transport: await mod.sheetsTransport(), SheetsConnectionError: mod.SheetsConnectionError };
}

function reply(body: unknown, status = 200) {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
}

describe("Apps Script transport", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_SCRIPT_URL", URL);
    vi.stubEnv("GOOGLE_SCRIPT_SECRET", "s".repeat(32));
    vi.stubEnv("SESSION_PASSWORD", "p".repeat(40));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("sends the action, secret and payload Code.gs expects, and returns its data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply({ ok: true, data: { valueRanges: [{ values: [["id"]] }] } }));
    vi.stubGlobal("fetch", fetchMock);
    const { transport } = await loadTransport();
    const res = await transport.valuesBatchGet({ ranges: ["'Events'"], valueRenderOption: "FORMULA" });
    expect(res.valueRanges?.[0].values).toEqual([["id"]]);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(URL);
    expect(JSON.parse(init.body)).toEqual({
      secret: "s".repeat(32),
      action: "valuesBatchGet",
      ranges: ["'Events'"],
      valueRenderOption: "FORMULA",
    });
  });

  it("explains a wrong secret", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => reply({ ok: false, error: "unauthorized" })),
    );
    const { transport, SheetsConnectionError } = await loadTransport();
    await expect(transport.valuesBatchUpdate([])).rejects.toBeInstanceOf(SheetsConnectionError);
    await expect(transport.valuesBatchUpdate([])).rejects.toThrow(/secret doesn't match/);
  });

  it("explains a missing Sheets service and a non-public deployment", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => reply({ ok: false, error: "sheets-service-missing" })),
    );
    let t = (await loadTransport()).transport;
    await expect(t.get({ fields: "sheets.properties" })).rejects.toThrow(/old version/);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async () => reply("<html>Sign in</html>")),
    );
    t = (await loadTransport()).transport;
    await expect(t.get({ fields: "sheets.properties" })).rejects.toThrow(/Who has access/);
  });
});
