// Builds dist/iota-demo.html: the whole app in one file with an in-browser stand-in
// for the server, so it can be tried without installing anything.
import { build } from 'esbuild';
import fs from 'node:fs';

const js = (await build({ entryPoints: ['demo/entry.js'], bundle: true, format: 'iife', minify: true, write: false, target: 'es2020' }))
  .outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('public/css/styles.css', 'utf8') + fs.readFileSync('demo/demo.css', 'utf8');
const favicon = 'data:image/svg+xml,' + encodeURIComponent(fs.readFileSync('public/favicon.svg', 'utf8').trim());

const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>IOTA demo</title>
<meta name="claude:search" content="A clickable demo of IOTA, a study portal where university students sign in with a campus email and one-time code, pick their department, degree and courses, and browse or upload lectures, notes and past papers per course. Clean blue and white web app with course cards, tabs, an upload form and an admin review queue.">
<link rel="icon" href="${favicon}">
<style>${css}</style>
</head>
<body>
<header class="topbar" id="topbar" hidden></header>
<main id="app" class="app" aria-live="polite"><div class="center-load"><span class="spinner" aria-label="Loading"></span></div></main>
<div id="toasts" class="toasts" role="status" aria-live="polite"></div>
<dialog id="modal" class="modal"></dialog>
<script>${js}</script>
</body>
</html>
`;
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/iota-demo.html', page);
console.log(`dist/iota-demo.html  ${(page.length / 1024).toFixed(0)} KB`);
