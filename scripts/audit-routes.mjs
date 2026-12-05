import fs from 'node:fs';
import path from 'node:path';

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

const files = [...walk('src'), ...walk('server'), 'server.ts'];
const feCalls = new Set();
const beRoutes = new Set();

for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  if (f.startsWith('src')) {
    for (const m of src.matchAll(/apiFetch(?:<[^>]*>)?\(\s*[`'"]([^`'"]+)/g)) {
      let url = m[1];
      if (!url.startsWith('/api')) continue;
      url = url.split('?')[0];
      url = url.replace(/\$\{[^}]*\}/g, ':id');
      url = url.replace(/\/:[^/]+/g, '/:id');
      feCalls.add(url.replace(/\/$/, ''));
    }
  } else {
    for (const m of src.matchAll(/(?:app|router)\.(get|post|put|patch|delete)\(\s*'([^']+)'/g)) {
      let url = m[2];
      if (!url.startsWith('/api')) url = '/api' + url;
      url = url.replace(/\/:[^/]+/g, '/:id');
      beRoutes.add(url.replace(/\/$/, ''));
    }
  }
}

const missing = [...feCalls].filter((u) => !beRoutes.has(u)).sort();
const unused = [...beRoutes].filter((u) => !feCalls.has(u)).sort();
console.log('Frontend endpoints:', feCalls.size, '| Backend routes:', beRoutes.size);
console.log('\n=== HIANYZO BACKEND VEGPONTOK (' + missing.length + ') ===');
missing.forEach((u) => console.log(' ', u));
console.log('\n=== NEM HASZNALT BACKEND VEGPONTOK (' + unused.length + ') ===');
unused.forEach((u) => console.log(' ', u));
