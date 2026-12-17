// Upload the instruments `pnpm import-mainstage` built in app/local/ to the
// "my sounds" bucket (VITE_SAMPLES_BUCKET, from .env.local or the
// environment), with gcloud.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const app = join(import.meta.dirname, '..');
const fromFile = (f) => (existsSync(join(app, f)) ? /^VITE_SAMPLES_BUCKET=(.*)$/m.exec(readFileSync(join(app, f), 'utf8'))?.[1]?.trim() : undefined);
const bucket = process.env.VITE_SAMPLES_BUCKET || fromFile('.env.local') || fromFile('.env');
if (!bucket) throw new Error('Set VITE_SAMPLES_BUCKET in app/.env.local first (see .env.example).');

for (const inst of ['piano', 'guitar']) {
  const dir = join(app, 'local', inst);
  if (!existsSync(join(dir, 'dsp-meta.json'))) {
    console.log(`${inst}: not built (run pnpm import-mainstage), skipped`);
    continue;
  }
  console.log(`${inst} → gs://${bucket}/${inst}/`);
  execFileSync('gcloud', ['storage', 'rsync', dir, `gs://${bucket}/${inst}`, '--recursive', '--delete-unmatched-destination-objects', '--exclude', '.*\\.dsp$'], { stdio: 'inherit' });
}
console.log('Done. Browsers that already cached older files: open Leadsheet with ?mysounds=off, then ?mysounds=on.');
