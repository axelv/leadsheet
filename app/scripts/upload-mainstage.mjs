// Upload the instruments `pnpm import-mainstage` built in app/local/ to the
// private "my sounds" bucket (VITE_SAMPLES_BUCKET, from .env.local or the
// environment), with gcloud. Refuses a bucket that could be public.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const app = join(import.meta.dirname, '..');
const fromFile = (f) => (existsSync(join(app, f)) ? /^VITE_SAMPLES_BUCKET=(.*)$/m.exec(readFileSync(join(app, f), 'utf8'))?.[1]?.trim() : undefined);
const bucket = process.env.VITE_SAMPLES_BUCKET || fromFile('.env.local') || fromFile('.env');
if (!bucket) throw new Error('Set VITE_SAMPLES_BUCKET in app/.env.local first (see .env.example).');

const gcloud = (...args) => execFileSync('gcloud', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });

// the samples may only go to a bucket nobody else can read
const info = JSON.parse(gcloud('storage', 'buckets', 'describe', `gs://${bucket}`, '--format=json'));
if (info.public_access_prevention !== 'enforced') throw new Error(`gs://${bucket} doesn't enforce public access prevention. Create it with the Terraform in infra/, or: gcloud storage buckets update gs://${bucket} --public-access-prevention`);
const policy = JSON.parse(gcloud('storage', 'buckets', 'get-iam-policy', `gs://${bucket}`, '--format=json'));
const open = (policy.bindings ?? []).filter((b) => b.members?.some((m) => m === 'allUsers' || m === 'allAuthenticatedUsers'));
if (open.length) throw new Error(`gs://${bucket} grants access to allUsers or allAuthenticatedUsers: remove that first.`);

for (const inst of ['piano', 'guitar']) {
  const dir = join(app, 'local', inst);
  if (!existsSync(join(dir, 'dsp-meta.json'))) {
    console.log(`${inst}: not built (run pnpm import-mainstage), skipped`);
    continue;
  }
  console.log(`${inst} → gs://${bucket}/${inst}/`);
  execFileSync('gcloud', ['storage', 'rsync', dir, `gs://${bucket}/${inst}`, '--recursive', '--delete-unmatched-destination-objects', '--exclude', '.*\\.dsp$'], { stdio: 'inherit' });
}
console.log('Done. Browsers that already cached older files: open Leadsheet with ?mysounds=off then ?mysounds=on.');
