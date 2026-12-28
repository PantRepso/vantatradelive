import { describe, expect, it } from "vitest";
import worker from "../src/index";

const env = (body: string) => ({
  DASHBOARD_PASSWORD: "x".repeat(24),
  BOT: { idFromName: () => "id", get: () => ({ fetch: async () => new Response(body) }) },
});

describe("health dengan jawaban Durable Object yang tidak wajar", () => {
  for (const body of ["", "{}", "<html>"]) it(`tidak dianggap sehat: ${JSON.stringify(body)}`, async () => {
    const res = await worker.fetch(new Request("https://x/api/health?deep=1"), env(body));
    const h = (await res.json()) as any;
    expect(res.status).toBe(503);
    expect(h.ok).toBe(false);
    expect(h.durableObject.failedStep).toBe("durableResponse");
    expect(h.durableObject.response.bytes).toBe(body.length);
  });
});
