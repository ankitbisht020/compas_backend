import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pino } from 'pino';
import request from 'supertest';
import { createApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { AppContext } from '../src/context.ts';
import { openDatabase } from '../src/db/client.ts';
import { seed } from '../src/db/seed.ts';
import { clock } from '../src/lib/clock.ts';
import { mockPayments } from '../src/services/payments.ts';
import type { SmsProvider } from '../src/services/sms.ts';

/** 10:00 IST on 10 Dec 2026: the "today" the demo data was written for. */
export const START = new Date('2026-12-10T10:00:00+05:30');

let now = START.getTime();
clock.now = () => new Date(now);

export function setNow(date: Date) {
  now = date.getTime();
}
export function advanceMinutes(minutes: number) {
  now += minutes * 60 * 1000;
}

/** A fresh in-memory database with the demo data, and an HTTP client for the app. */
export async function setup() {
  setNow(START);
  const database = await openDatabase({});
  await database.migrate();
  await seed(database.db);
  const sent: { phone: string; code: string }[] = [];
  const sms: SmsProvider = {
    async sendOtp(phone, code) {
      sent.push({ phone, code });
    },
  };
  // Uploaded files go to a throwaway folder, not the real uploads/.
  const uploads = mkdtempSync(join(tmpdir(), 'compass-uploads-'));
  const ctx: AppContext = {
    config: loadConfig({ NODE_ENV: 'test', UPLOADS_DIR: uploads }),
    db: database.db,
    log: pino({ level: 'silent' }),
    sms,
    payments: mockPayments(),
  };
  const app = createApp(ctx);
  const api = request(app);

  /** Signs in through the real OTP flow and returns an Authorization header. */
  async function signIn(phone: string) {
    await api.post('/v1/auth/otp').send({ phone }).expect(200);
    const code = sent.filter((s) => s.phone === phone).at(-1)!.code;
    const res = await api.post('/v1/auth/verify').send({ phone, code }).expect(200);
    return {
      auth: { Authorization: `Bearer ${res.body.accessToken as string}` },
      refreshToken: res.body.refreshToken as string,
      body: res.body,
    };
  }

  const close = async () => {
    await database.close();
    rmSync(uploads, { recursive: true, force: true });
  };
  return { api, ctx, sent, signIn, close };
}
