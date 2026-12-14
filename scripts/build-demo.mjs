#!/usr/bin/env node
/**
 * The public demo build: a static export of the clinic with no server behind it.
 *
 * Three things make HMS different from a Vite app that can just set a flag:
 *
 *   1. it has 50-odd `/api/*` routes, and `output: 'export'` refuses a dynamic API route
 *      ("missing generateStaticParams()"), so the API tree is removed from the copy that is built;
 *   2. every screen fetches, and the client's one choke point (`api()` in src/lib/client.ts) reads
 *      the bundled fixtures instead when NEXT_PUBLIC_DEMO=1;
 *   3. one layout reads the licence from request headers, which does not exist in a static export,
 *      so it is replaced with the demo's own label in the copy.
 *
 * The source tree is never modified: everything happens in a scratch copy, which is deleted after
 * the export, and the output is `dist/`.
 *
 *   node scripts/build-demo.mjs
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = process.cwd();
const WORK = resolve('/tmp/hms-demo-build');
const SHA = process.env.BUILD_SHA
  || (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', cwd: ROOT }).trim(); } catch { return 'dev'; } })();

if (!existsSync(join(ROOT, 'demo', 'fixtures.json'))) {
  console.error('REFUSING: demo/fixtures.json is missing — run scripts/make-demo-fixtures.mjs first');
  process.exit(1);
}
const bundle = JSON.parse(readFileSync(join(ROOT, 'demo', 'fixtures.json'), 'utf8'));
if (!bundle.fixtures || !Object.keys(bundle.fixtures).length) {
  console.error('REFUSING: demo/fixtures.json carries no fixtures');
  process.exit(1);
}

console.log(`· copying the tree to ${WORK}`);
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
// every build config the repo actually has: a missing postcss config builds a stylesheet with no
// Tailwind in it, which looks like a design failure rather than a copy failure
const CONFIGS = ['package.json', 'package-lock.json', 'tsconfig.json',
  'next.config.mjs', 'next.config.js', 'tailwind.config.ts', 'tailwind.config.js',
  'postcss.config.js', 'postcss.config.mjs', 'postcss.config.cjs'];
for (const entry of ['src', 'public', 'prisma', 'demo', ...CONFIGS]) {
  if (existsSync(join(ROOT, entry))) cpSync(join(ROOT, entry), join(WORK, entry), { recursive: true });
}
// linked, not copied: a copied tree gives the export a second React and every prerendered page
// dies on "Cannot read properties of null (reading 'useContext')"
symlinkSync(join(ROOT, 'node_modules'), join(WORK, 'node_modules'), 'dir');

// 1. no API in a static export
rmSync(join(WORK, 'src', 'app', 'api'), { recursive: true, force: true });

// 2. the licence comes from a request header the export does not have
const layout = join(WORK, 'src', 'app', 'dashboard', 'layout.tsx');
let text = readFileSync(layout, 'utf8');
text = text.replace(/import \{ readLicense \} from '@\/lib\/license';\n/, '');
text = text.replace(/\/\*\*[\s\S]*?\*\/\s*export default function DashboardLayout/, 'export default function DashboardLayout');
text = text.replace(/const lic = readLicense\(\);[\s\S]*?: 'نسخة بدون ترخيص — للاستخدام المحلي';/,
  "// a static export has no request headers, so the demo says what it is instead of reading a licence.\n  // The whole sentence, not a cut one: «على جهازك» is the half that tells a visitor the data is his.\n  const licenceLabel = 'نسخة تجريبية — بيانات وهمية على جهازك';");
writeFileSync(layout, text);

// 3. the export config, and the sha the demo was built from
const cfg = join(WORK, 'next.config.mjs');
let config = readFileSync(cfg, 'utf8');
if (!config.includes("output: 'export'")) {
  // the config is `const nextConfig = {…}; export default nextConfig;`
  const patched = config.replace(/const nextConfig\s*=\s*\{/, "const nextConfig = {\n  output: 'export',\n  images: { unoptimized: true },");
  if (patched === config) {
    console.error('REFUSING: could not find `const nextConfig = {` in next.config.mjs, so the export would silently build a server app');
    process.exit(1);
  }
  // a static export cannot carry headers(); the demo has no server to send them
  writeFileSync(cfg, patched.replace(/\n  async headers\(\)[\s\S]*?\n  \},/, ''));
}

// 4. dynamic routes: a static export needs generateStaticParams, and a client component cannot
//    export it. The patient file is the one dynamic screen the demo carries, so its component is
//    moved aside and a small server page lists the ids the fixtures hold.
const patientDir = join(WORK, 'src', 'app', 'dashboard', 'patients', '[id]');
if (existsSync(join(patientDir, 'page.tsx'))) {
  const client = join(patientDir, 'PatientFileClient.tsx');
  cpSync(join(patientDir, 'page.tsx'), client);
  writeFileSync(join(patientDir, 'page.tsx'), `import Client from './PatientFileClient';
import bundle from '../../../../../demo/fixtures.json';

export const dynamicParams = false;

/** One page per patient in the bundle: the demo has no server to resolve an id at request time. */
export function generateStaticParams() {
  const rows = (bundle as any).fixtures['GET /api/patients']?.items ?? [];
  return rows.map((p: any) => ({ id: p.id }));
}

export default function Page() {
  // the client component reads the id with useParams(), so it needs no props
  return <Client />;
}
`);
}

// the review page is reached from a WhatsApp link with a real appointment token; a synthetic one
// renders a not-found page, which is worse than not carrying the screen at all
rmSync(join(WORK, 'src', 'app', 'review'), { recursive: true, force: true });

// 5. the renewal banner reads the licence from a request header; a static export has no request
const banner = join(WORK, 'src', 'components', 'dashboard', 'LicenseBanner.tsx');
if (existsSync(banner)) {
  writeFileSync(banner, `/** In the demo build there is no gate and no licence header, so the banner has nothing to say. */
export function LicenseBanner() {
  return null;
}
`);
}

console.log(`· building the demo at ${SHA}`);
execFileSync('npx', ['next', 'build'], {
  cwd: WORK,
  stdio: 'inherit',
  env: { ...process.env, NEXT_PUBLIC_DEMO: '1', NEXT_PUBLIC_BUILD_SHA: SHA, NODE_ENV: 'production' },
});

rmSync(join(ROOT, 'dist'), { recursive: true, force: true });
cpSync(join(WORK, 'out'), join(ROOT, 'dist'), { recursive: true });
writeFileSync(join(ROOT, 'dist', 'demo-build.json'), JSON.stringify({ buildSha: SHA, fixtures: Object.keys(bundle.fixtures).length, generatedAt: bundle.generatedAt }, null, 1));
rmSync(WORK, { recursive: true, force: true });
console.log(`· dist/ written: sha ${SHA}, ${Object.keys(bundle.fixtures).length} fixture(s)`);
