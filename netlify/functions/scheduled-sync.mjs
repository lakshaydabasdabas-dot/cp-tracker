import { syncAll } from './_lib/core.mjs';

export default async function scheduledSync() {
  const res = await syncAll(null, { maxUsers: 16, budgetMs: 22000 });
  console.log(`[scheduled-sync] users=${res.usersProcessed} synced=${res.synced} errors=${res.errors.length}`);
  if (res.errors.length > 0) {
    console.error('[scheduled-sync] errors:', res.errors.join('; '));
  }
}

export const config = {
  schedule: '*/5 * * * *',
};
