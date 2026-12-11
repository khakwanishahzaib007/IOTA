import { start } from './start.js';

start().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
