import { expect, test } from "vitest";
import { TraderBot } from "../src/bot";

test("toggle paper dan live; live terkunci tanpa konfigurasi", async () => {
  const kv = new Map<string, any>();
  const storage = { get: async (k: string) => kv.get(k), put: async (o: any) => { for (const k in o) kv.set(k, structuredClone(o[k])); }, setAlarm: async () => {}, getAlarm: async () => null };
  const bot = new TraderBot({ storage }, {});
  const call = (p: string) => bot.fetch(new Request(`https://bot${p}`));
  expect((await call("/toggle?mode=live&on=1")).status).toBe(409);
  const s: any = await (await call("/toggle?mode=paper&on=1")).json();
  expect([s.on.paper, s.on.live, s.balance]).toEqual([true, false, 100]);
});
