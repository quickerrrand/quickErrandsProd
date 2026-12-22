import { afterEach, describe, expect, it, vi } from "vitest";
import { EmailService, maskEmail } from "../src/modules/notifications/services/email.service";

const config = (values: Record<string, string>) => ({ get: (k: string) => values[k] }) as any;

describe("EmailService", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("provider none sends nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await new EmailService(config({})).send({ to: "ada@example.com", subject: "s", text: "code 123456" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(maskEmail("ada@example.com")).toBe("a***@example.com");
  });

  it("resend requires a key and sender, posts to the API and throws on failure", async () => {
    expect(() => new EmailService(config({ EMAIL_PROVIDER: "resend" }))).toThrow("RESEND_API_KEY");
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, status: 422 });
    vi.stubGlobal("fetch", fetchMock);
    const svc = new EmailService(config({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_x", EMAIL_FROM: "QuickErrand <no-reply@q.ng>" }));
    await svc.send({ to: "ada@example.com", subject: "Hi", text: "Body" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_x");
    expect(JSON.parse(init.body)).toEqual({ from: "QuickErrand <no-reply@q.ng>", to: ["ada@example.com"], subject: "Hi", text: "Body" });
    await expect(svc.send({ to: "ada@example.com", subject: "Hi", text: "Body" })).rejects.toThrow("422");
  });
});
