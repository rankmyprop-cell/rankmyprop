'use strict';
/**
 * Phase 6 Migration Script (Non-destructive):
 * Backs up Blue Guardian offer documents from Firestore to backups/blue-guardian-offers-backup.json
 * and deactivates them + clears discount codes while preserving the Blue Guardian firm record.
 *
 * Usage: node scripts/disable-blue-guardian-offer.cjs --apply
 * (Dry-run by default without --apply)
 */
const fs = require('node:fs');
const path = require('node:path');
const { initializeApp, applicationDefault, getApps } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

async function main() {
  const apply = process.argv.includes('--apply');
  if (!getApps().length) {
    initializeApp({ credential: applicationDefault() });
  }
  const db = getFirestore();
  const snapshot = await db.collection('offers').get();
  const matches = snapshot.docs.filter((doc) => {
    const d = doc.data() || {};
    return /blue.?guardian/i.test(`${doc.id} ${d.name || ''} ${d.slug || ''} ${d.firmId || ''}`);
  });

  const backup = matches.map((doc) => ({ id: doc.id, data: doc.data() }));
  const backupPath = path.resolve(__dirname, '../backups/blue-guardian-offers-backup.json');
  fs.mkdirSync(path.dirname(backupPath), { recursive: true });
  fs.writeFileSync(backupPath, JSON.stringify(backup, null, 2));
  console.log(`[backup] Saved ${backup.length} Blue Guardian offer docs to ${backupPath}`);

  if (!apply) {
    console.log('[dry-run] Pass --apply to deactivate offers and clear code fields.');
    return;
  }

  for (const doc of matches) {
    await doc.ref.update({
      active: false,
      code: '',
      discount: '',
      updatedAt: FieldValue.serverTimestamp(),
    });
    console.log(`[updated] offers/${doc.id} -> active=false, code=""`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
