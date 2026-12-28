// Extension-only builder for WAIncognito (Firefox & Chrome MV3).
// Derives every copied file from manifest.json + shared/bundle_manifest.js and stamps
// version from package.json so manifest.json stays clean for upstream merges.

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSS, DEFERRED, MAIN_CRITICAL, MAIN_REST, UI } from './bundle-defs.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

const readSource = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '');

function isUmdBundle(rel) {
  const head = readSource(join(ROOT, rel)).slice(0, 600);
  return /define\s*\.\s*amd|typeof\s+exports\s*===?\s*['"]object['"]|typeof\s+module\s*===?\s*['"]object['"]/.test(head);
}

function wrapUmd(src) {
  return ';(function(){var define=void 0, exports=void 0, module=void 0;' + src + '\n})();';
}

function dirSize(dir) {
  if (!existsSync(dir)) return 0;
  let total = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, e.name);
    total += e.isDirectory() ? dirSize(abs) : statSync(abs).size;
  }
  return total;
}

const human = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(2)} MB`);

function collectFiles(manifest) {
  const refs = new Set();
  const add = (f) => { if (f) refs.add(f); };
  const walkIcons = (obj) => { if (obj) for (const v of Object.values(obj)) add(v); };

  walkIcons(manifest.icons);
  walkIcons(manifest.action?.default_icon && typeof manifest.action.default_icon === 'object' ? manifest.action.default_icon : null);
  if (typeof manifest.action?.default_icon === 'string') add(manifest.action.default_icon);

  if (manifest.action?.default_popup) {
    add(manifest.action.default_popup);
    const popupPath = join(ROOT, manifest.action.default_popup);
    if (existsSync(popupPath)) {
      const html = readSource(popupPath);
      for (const m of html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) add(m[1]);
      for (const m of html.matchAll(/<link[^>]+href=["']([^"']+)["']/gi)) add(m[1]);
    }
  }

  for (const f of manifest.background?.scripts ?? []) add(f);
  if (manifest.background?.service_worker) add(manifest.background.service_worker);

  for (const cs of manifest.content_scripts ?? []) {
    for (const f of cs.js ?? []) add(f);
    for (const f of cs.css ?? []) add(f);
  }

  for (const r of manifest.declarative_net_request?.rule_resources ?? []) add(r.path);

  if (manifest.default_locale && existsSync(join(ROOT, '_locales'))) {
    const walkLocales = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const abs = join(dir, e.name);
        if (e.isDirectory()) walkLocales(abs);
        else refs.add(relative(ROOT, abs));
      }
    };
    walkLocales(join(ROOT, '_locales'));
  }

  for (const f of [...MAIN_CRITICAL, ...MAIN_REST, ...DEFERRED, ...UI, ...CSS]) add(f);

  for (const war of manifest.web_accessible_resources ?? []) {
    for (const pat of war.resources ?? []) {
      const m = pat.match(/^(.+)\/\*$/);
      if (m) {
        const dir = join(ROOT, m[1]);
        if (existsSync(dir)) {
          const walk = (d) => {
            for (const e of readdirSync(d, { withFileTypes: true })) {
              const abs = join(d, e.name);
              if (e.isDirectory()) walk(abs);
              else refs.add(relative(ROOT, abs));
            }
          };
          walk(dir);
        }
      } else {
        add(pat);
      }
    }
  }

  return [...refs].filter((f) => existsSync(join(ROOT, f))).sort();
}

function copyInto(files, destDir) {
  mkdirSync(destDir, { recursive: true });
  for (const f of files) {
    const dest = join(destDir, f);
    mkdirSync(dirname(dest), { recursive: true });
    // Force UMD vendor libraries (pako, pbf, sweetalert) to bind browser globals when
    // injected into WhatsApp Web's page world where AMD `define` is present.
    if (f.startsWith('lib/') && f.endsWith('.js') && isUmdBundle(f)) {
      writeFileSync(dest, wrapUmd(readSource(join(ROOT, f))));
    } else {
      cpSync(join(ROOT, f), dest);
    }
  }
}

function formatManifest(manifest, version) {
  const m = structuredClone(manifest);
  m.version = version;
  return m;
}

function buildFirefox(manifest, files) {
  const out = join(DIST, 'extension', 'firefox');
  rmSync(out, { recursive: true, force: true });
  copyInto(files, out);
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(formatManifest(manifest, pkg.version), null, 2)}\n`);
  console.log(`  firefox  ${relative(ROOT, out)}  (${human(dirSize(out))}, ${files.length} files)`);
}

function buildChrome(manifest, files) {
  const out = join(DIST, 'extension', 'chrome');
  rmSync(out, { recursive: true, force: true });
  copyInto(files, out);

  const m = structuredClone(manifest);
  const bg = m.background ?? {};
  const sw = bg.service_worker ?? (Array.isArray(bg.scripts) ? bg.scripts[bg.scripts.length - 1] : undefined);
  m.background = sw ? { service_worker: sw } : bg;
  delete m.browser_specific_settings;
  m.version = pkg.version;

  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(m, null, 2)}\n`);
  console.log(`  chrome   ${relative(ROOT, out)}  (${human(dirSize(out))}, ${files.length} files)`);
}

const arg = process.argv.find((a) => a.startsWith('--target='));
const target = arg ? arg.split('=')[1] : null;
const manifest = JSON.parse(readSource(join(ROOT, 'manifest.json')));
const files = collectFiles(manifest);

console.log(`WAIncognito extension build  version ${pkg.version}  ${files.length} manifest files\n`);
const targets =
  target === 'extension' ? ['firefox', 'chrome'] :
  target ? [target] :
  ['firefox', 'chrome'];

for (const t of targets) {
  if (t === 'firefox') buildFirefox(manifest, files);
  else if (t === 'chrome') buildChrome(manifest, files);
  else throw new Error(`Unknown target "${t}". Use firefox, chrome, or extension.`);
}
