import type { Database } from './migrations.ts';
import { catalogGate } from './catalog-gate.ts';
import { addAlertSchema } from './alert-schema.ts';
import { snapshotCatalog, readCatalog, checkDatabase } from '../backup/database.ts';
import { canonicalCatalog, planBackup } from '../backup/format.ts';
import { safetyBackup, type BackupFiles } from '../backup/service.ts';
export async function migratePriceAlerts(db: Database, files: BackupFiles, snapshot: () => Promise<string>) { const version = (await db.getFirstAsync<{
    user_version: number;
}>('PRAGMA user_version'))?.user_version; if (version === 7) {
    await checkDatabase(db);
    return;
} if (version !== 6)
    throw Error('Alertas requerem migração a partir do banco v6.'); const gate = catalogGate(db); if (gate.getSnapshot().fault || await files.journal.read() !== null)
    throw Error('Resolva a recuperação pendente antes de atualizar.'); return gate.exclusive('Preparando alertas locais com segurança…', async () => { const before = await snapshotCatalog(db), portable = await safetyBackup(before, files, {}), raw = await snapshot(); if (!/^wish-pre-v7-[a-f0-9-]{36}\.db$/.test(raw))
    throw Error('Snapshot v6 não confirmado.'); await planBackup({ ...before, alerts: [], alert_states: [] }, files.readPhoto, files.hash); await db.withTransactionAsync(async () => { if (canonicalCatalog(await readCatalog(db)) !== canonicalCatalog(before))
    throw Error('Catálogo mudou durante a preparação.'); await addAlertSchema(db); await db.runAsync("INSERT INTO app_settings(key,value) VALUES('pre_v7_backup_name',?)", raw); await db.runAsync("INSERT INTO app_settings(key,value) VALUES('pre_v7_portable_name',?)", portable); const { alerts, alert_states, ...legacy } = await readCatalog(db); if (alerts?.length || alert_states?.length || canonicalCatalog(legacy) !== canonicalCatalog(before))
    throw Error('Migração não preservou o catálogo.'); }); await checkDatabase(db); await readCatalog(db); return { raw, portable }; }); }
