/**
 * Compass admin tasks from the command line. Day-to-day work (applications, trip review,
 * cancellations, help requests) is in the admin panel at /admin in the web portal; this sets
 * up who can open it. Run against the database in .env:
 *
 *   npm run admin -- make-admin <phone>                   let this number into the admin panel
 *   npm run admin -- remove-admin <phone>
 *   npm run admin -- trips:review                         trips waiting for review
 *   npm run admin -- trips:approve <tripId>               put a trip live
 *   npm run admin -- trips:reject <tripId> "<note>"       back to draft, with a note for the organiser
 *   npm run admin -- organisers                           organisers and their settings
 *   npm run admin -- custom-cancellation <organiserId> on|off
 *                                                         allow per-trip refund rules, or turn them off
 *                                                         (their trips go back to the standard rules)
 */
import { pino } from 'pino';
import { asc, eq } from 'drizzle-orm';
import { loadConfig } from '../config.ts';
import type { AppContext } from '../context.ts';
import { openDatabase } from '../db/client.ts';
import { organiserMembers, organisers, trips, users } from '../db/schema.ts';
import { phone as phoneSchema } from '../lib/validation.ts';
import { approveTrip, rejectTrip } from '../services/partner-trips.ts';
import { mockPayments } from '../services/payments.ts';
import { consoleSms } from '../services/sms.ts';

const [command, ...args] = process.argv.slice(2);
const config = loadConfig();
const database = await openDatabase({ url: config.DATABASE_URL, pgliteDir: config.pgliteDir });
const log = pino({ level: 'warn' });
const ctx: AppContext = { config, db: database.db, log, sms: consoleSms(log), payments: mockPayments() };

function usage(): never {
  throw new Error('Commands: make-admin <phone>, remove-admin <phone>, trips:review, trips:approve <tripId>, trips:reject <tripId> "<note>", organisers, custom-cancellation <organiserId> on|off');
}

try {
  await database.migrate();
  switch (command) {
    case 'make-admin': {
      const phone = phoneSchema.parse(args[0] ?? '');
      // Creates the account if this number has never signed in; they log in with an OTP as usual.
      await ctx.db.insert(users).values({ phone, role: 'admin' }).onConflictDoUpdate({ target: users.phone, set: { role: 'admin' } });
      console.log(`${phone} can now open the admin panel.`);
      break;
    }
    case 'remove-admin': {
      const phone = phoneSchema.parse(args[0] ?? '');
      const [user] = await ctx.db.select().from(users).where(eq(users.phone, phone)).limit(1);
      if (!user || user.role !== 'admin') throw new Error(`${phone} is not an admin.`);
      const [member] = await ctx.db.select().from(organiserMembers).where(eq(organiserMembers.userId, user.id)).limit(1);
      await ctx.db.update(users).set({ role: member ? 'organiser' : 'traveller' }).where(eq(users.id, user.id));
      console.log(`${phone} is no longer an admin.`);
      break;
    }
    case 'trips:review': {
      const rows = await ctx.db
        .select({ id: trips.id, title: trips.title, organiser: organisers.name, submittedAt: trips.submittedAt })
        .from(trips)
        .innerJoin(organisers, eq(organisers.id, trips.organiserId))
        .where(eq(trips.status, 'in_review'))
        .orderBy(asc(trips.submittedAt));
      if (rows.length === 0) console.log('No trips are waiting for review.');
      for (const r of rows) console.log(`${r.id}\t${r.title}\t${r.organiser}\tsubmitted ${r.submittedAt?.toISOString() ?? '?'}`);
      break;
    }
    case 'trips:approve': {
      if (!args[0]) usage();
      await approveTrip(ctx, args[0]);
      console.log(`${args[0]} is live.`);
      break;
    }
    case 'trips:reject': {
      if (!args[0] || !args[1]) usage();
      await rejectTrip(ctx, args[0], args[1]);
      console.log(`${args[0]} is back in draft with your note.`);
      break;
    }
    case 'organisers': {
      const rows = await ctx.db.select().from(organisers).orderBy(asc(organisers.name));
      for (const o of rows) {
        console.log(`${o.id}\t${o.name}\tverified=${o.verified}\tcustom-cancellation=${o.customCancellation ? 'on' : 'off'}`);
      }
      break;
    }
    case 'custom-cancellation': {
      const [id, value] = args;
      if (!id || (value !== 'on' && value !== 'off')) usage();
      const [row] = await ctx.db
        .update(organisers)
        .set({ customCancellation: value === 'on' })
        .where(eq(organisers.id, id))
        .returning({ name: organisers.name });
      if (!row) throw new Error(`No organiser with id "${id}". Run "npm run admin -- organisers" to list them.`);
      if (value === 'off') {
        // New bookings go back to the standard rules; existing bookings keep the rules they were made under.
        await ctx.db.update(trips).set({ refundRules: null }).where(eq(trips.organiserId, id));
      }
      console.log(`${row.name}: custom refund rules ${value === 'on' ? 'allowed' : 'turned off; their trips use the standard rules again'}.`);
      break;
    }
    default:
      usage();
  }
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await database.close();
}
