// Világos téli mód: a fixen sötét felületek/szövegek párosítása `dark:` változattal.
// Használat: node scripts/theme-codemod.mjs [--write]
import fs from 'node:fs';

const WRITE = process.argv.includes('--write');

// Csak a fő, felhasználói nézetek. A videólejátszó/overlay és a staff panelek külön kezelendők.
const FILES = [
  'src/components/SearchView.tsx',
  'src/components/CommunityHubView.tsx',
  'src/components/EconomyAndRanksView.tsx',
  'src/components/ProfileView.tsx',
  'src/components/HoMessengerView.tsx',
  'src/components/UploadView.tsx',
  'src/components/WeeklyContestView.tsx',
  'src/components/StickerStudioView.tsx',
  'src/components/ExplorePortalView.tsx',
  'src/components/FriendFinderView.tsx',
  'src/components/WellbeingView.tsx',
  'src/components/VirtualWorldView.tsx',
  'src/components/CreatorStudioView.tsx',
];

// token -> [light osztaly, dark osztaly]
const RULES = [
  ['bg-[#0B172A]', 'bg-white', 'bg-[#0B172A]'],
  ['bg-[#0B172A]/95', 'bg-white/95', 'bg-[#0B172A]/95'],
  ['bg-[#0B172A]/90', 'bg-white/90', 'bg-[#0B172A]/90'],
  ['bg-[#0B172A]/80', 'bg-white/90', 'bg-[#0B172A]/80'],
  ['bg-[#060D1A]', 'bg-[#F0F7FF]', 'bg-[#060D1A]'],
  ['border-slate-800', 'border-slate-200', 'border-slate-800'],
  ['border-slate-700', 'border-slate-300', 'border-slate-700'],
  ['bg-slate-900/80', 'bg-white/90', 'bg-slate-900/80'],
  ['bg-slate-900/70', 'bg-white/90', 'bg-slate-900/70'],
  ['bg-slate-900/60', 'bg-white/90', 'bg-slate-900/60'],
  ['bg-slate-900', 'bg-white', 'bg-slate-900'],
  ['text-slate-300', 'text-slate-600', 'text-slate-300'],
  ['text-slate-200', 'text-slate-700', 'text-slate-200'],
  ['text-slate-400', 'text-slate-500', 'text-slate-400'],
];

// Ezeken a sorokon nem nyúlunk a szöveghez/felülethez (média overlay, gradient, játékfelület)
const SKIP_LINE = /(from-black|via-black|to-black|bg-black|object-cover|mix-blend|text-shadow)/;

let totalChanged = 0;
const report = [];

for (const file of FILES) {
  if (!fs.existsSync(file)) {
    console.log('HIÁNYZIK:', file);
    continue;
  }
  const original = fs.readFileSync(file, 'utf8');
  const lines = original.split('\n');
  let changed = 0;

  const next = lines.map((line) => {
    if (SKIP_LINE.test(line)) return line;
    let out = line;
    for (const [token, light, dark] of RULES) {
      if (!out.includes(token)) continue;
      // már párosított (dark:bg-[#0B172A] stb.) -> kihagyjuk
      const paired = new RegExp(`dark:${token.replace(/[[\]/.]/g, (c) => '\\' + c)}`);
      if (paired.test(out)) continue;
      // szóhatárra cserélünk, hogy a bg-slate-900 ne rontsa a bg-slate-900/80-at
      const re = new RegExp(`(?<![\\w:/-])${token.replace(/[[\]/.]/g, (c) => '\\' + c)}(?![\\w/-])`, 'g');
      const replaced = out.replace(re, `${light} dark:${dark}`);
      if (replaced !== out) {
        out = replaced;
        changed++;
      }
    }
    return out;
  });

  if (changed > 0) {
    totalChanged += changed;
    report.push(`${changed.toString().padStart(3)}  ${file}`);
    if (WRITE) fs.writeFileSync(file, next.join('\n'));
  }
}

console.log(report.join('\n'));
console.log(`\nÖsszes csere: ${totalChanged} (${WRITE ? 'KIÍRVA' : 'dry-run'})`);
