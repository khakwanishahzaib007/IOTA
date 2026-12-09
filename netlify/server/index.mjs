// Netlify Server entry: runs the same Express app against Netlify Database and Blobs.
import { start } from '../../server/start.js';

await start({ netlify: true });

// Only the API goes to the server; the CDN serves everything in public/.
export const config = { path: ['/api/*'] };
