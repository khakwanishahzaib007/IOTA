// Copy the static site into public/ (kept apart from server code).
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('public', { recursive: true, force: true });
mkdirSync('public');
for (const f of ['index.html', 'styles.css', 'js']) cpSync(f, `public/${f}`, { recursive: true });
console.log('Built public/');
