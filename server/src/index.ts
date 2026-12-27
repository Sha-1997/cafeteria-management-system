// Server entry point: verify the database is reachable, then listen.

import app from './app.js';
import { config } from './config.js';
import { checkDatabaseConnection } from './db/prisma.js';

await checkDatabaseConnection();

app.listen(config.port, () => {
  console.log(`Cafeteria Management API running at http://localhost:${config.port}`);
  console.log(`Client origin allowed: ${config.clientOrigin}`);
});
