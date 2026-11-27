// Run once, right after switching the site to live Stripe keys.
//
// Customer IDs saved while testing belong to Stripe test mode, and live keys
// can't use them, so those accounts would get an error at checkout. This:
//   - keeps every active test subscription, so those early users keep their
//     free access
//   - clears the test-mode customer ID from every other account, so they get
//     a fresh live customer when they subscribe
//   - deletes unfinished (incomplete or canceled) test subscriptions
//
// Shows what it would change by default. Add --apply to make the changes:
//   npm run stripe:prepare-live            (preview)
//   npm run stripe:prepare-live -- --apply (make the changes)
import pg from "pg";

const apply = process.argv.includes("--apply");
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

const kept = await db.query(
  `select u.email from subscription s join "user" u on u.id = s."referenceId"
   where s.status in ('active', 'trialing') order by u.email`,
);
const customersToClear = await db.query(
  `select id, email from "user" u
   where "stripeCustomerId" is not null
     and not exists (
       select 1 from subscription s
       where s."referenceId" = u.id and s.status in ('active', 'trialing')
     )
   order by email`,
);
const subscriptionsToDelete = await db.query(
  `select s.id, u.email, s.status from subscription s join "user" u on u.id = s."referenceId"
   where s.status not in ('active', 'trialing') order by u.email`,
);

console.log(`Keeping ${kept.rowCount} active subscription(s) (free access):`);
for (const row of kept.rows) console.log(`  ${row.email}`);
console.log(`\nClearing the test-mode customer ID from ${customersToClear.rowCount} account(s):`);
for (const row of customersToClear.rows) console.log(`  ${row.email}`);
console.log(`\nDeleting ${subscriptionsToDelete.rowCount} unfinished test subscription(s):`);
for (const row of subscriptionsToDelete.rows) console.log(`  ${row.email} (${row.status})`);

if (apply) {
  await db.query(`update "user" set "stripeCustomerId" = null where id = any($1)`, [
    customersToClear.rows.map((row) => row.id),
  ]);
  await db.query(`delete from subscription where id = any($1)`, [
    subscriptionsToDelete.rows.map((row) => row.id),
  ]);
  console.log("\nDone. Those accounts can now subscribe with live Stripe checkout.");
} else {
  console.log("\nPreview only. Nothing was changed. Run again with --apply to make these changes.");
}

await db.end();
