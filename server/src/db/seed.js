// Insert sample data (npm run seed) — only when the books are empty,
// so it can never overwrite real data.

import { checkDatabaseConnection, pool } from './pool.js';
import { seedSampleDataIfEmpty } from '../services/sampleData.js';

await checkDatabaseConnection();

const seeded = await seedSampleDataIfEmpty();
console.log(
  seeded
    ? 'Sample data inserted. You can clear it later from Settings.'
    : 'Data already exists — nothing was changed.',
);

await pool.end();
