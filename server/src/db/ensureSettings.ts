// Run as the last step of `npm run migrate`: make sure the single
// settings row (id = 1) exists. Existing settings are never overwritten.

import { checkDatabaseConnection, prisma } from './prisma.js';

await checkDatabaseConnection();

await prisma.settings.upsert({
  where: { id: 1 },
  create: { id: 1, cafeteriaName: 'My Cafeteria', currency: 'AED' },
  update: {},
});

console.log('Database tables are ready.');
await prisma.$disconnect();
