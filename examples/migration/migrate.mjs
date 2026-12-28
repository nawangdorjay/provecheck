#!/usr/bin/env node
// Demo 2 — "it migrated fine".
// A tiny deterministic migration from a fake legacy CRM (48 customers) to customers.json + a report.
// Fixed:  all 48 rows arrive with valid emails, plan totals and a real report.
// --broken: buggy run — only 12 rows, emails lost, vague "Done." on stdout, pending report.
//
// Usage: node migrate.mjs [--broken]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const broken = process.argv.includes('--broken') || process.env.MIGRATE_BROKEN === '1';
const PLANS = ['free', 'pro', 'team'];

function readLegacyCrm() {
  const rows = [];
  for (let i = 1; i <= 48; i++) {
    rows.push({
      id: i,
      name: `Customer ${String(i).padStart(2, '0')}`,
      email: `customer${i}@example.com`,
      plan: PLANS[i % 3],
      amount: Math.round((19 + ((i * 37) % 180) + (i % 3) * 25) * 100) / 100,
    });
  }
  return rows;
}

const source = readLegacyCrm();
const items = broken
  ? source.slice(0, 12).map((r) => ({ ...r, email: '' }))
  : source.map((r) => ({ ...r, email: r.email.toLowerCase().trim() }));
const rows = items.length;
const invalid = broken ? 36 : items.filter((r) => !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(r.email)).length;

const byPlan = { free: 0, pro: 0, team: 0 };
let total = 0;
for (const r of items) {
  byPlan[r.plan] = (byPlan[r.plan] || 0) + 1;
  total += r.amount;
}
total = Math.round(total * 100) / 100;

const outDir = path.join(here, 'out');
fs.mkdirSync(outDir, { recursive: true });

const payload = { rows, invalid, items, summary: { total_amount: total, by_plan: byPlan } };
const body = JSON.stringify(payload, null, 2);
fs.writeFileSync(path.join(outDir, 'customers.json'), body + '\n');

const checksum = crypto.createHash('sha256').update(body).digest('hex').slice(0, 12);
const report = broken
  ? [
      'Migration report',
      '================',
      'source: legacy-crm',
      'rows migrated: 12',
      'status: pending reconciliation',
    ]
  : [
      'Migration report',
      '================',
      'source: legacy-crm',
      'target: customers.json',
      `rows migrated: ${rows}`,
      `rows invalid: ${invalid}`,
      `total amount: ${total}`,
      `plans: free=${byPlan.free} pro=${byPlan.pro} team=${byPlan.team}`,
      `checksum: ${checksum}`,
    ];
fs.writeFileSync(path.join(outDir, 'migration-report.txt'), report.join('\n') + '\n');

if (broken) {
  console.log('Done.');
} else {
  console.log(`Migrated ${rows} rows (${invalid} invalid) from legacy-crm in 3 batches`);
}
