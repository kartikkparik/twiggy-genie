// Run with: npm run db:seed
// Creates tables if needed and seeds the dataset. Safe to run again.
import { getDb } from '../src/db/index';
import { seedDatabase } from '../src/db/seed';

async function main() {
  const db = await getDb();
  const row = await db.one<{ count: number }>('SELECT count(*)::int AS count FROM restaurants');
  if (Number(row?.count ?? 0) > 0) {
    console.log(`Database already has ${row?.count} restaurants. Nothing to do.`);
  } else {
    const res = await seedDatabase(db);
    console.log(`Seeded ${res.restaurants} restaurants and ${res.dishes} dishes.`);
  }
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
