import {migratePriceAlerts} from './alert-migration.ts';
import type { Database } from './migrations.ts';
import { migrate } from './migrations.ts';
import { addHistorySchema } from './history-schema.ts';
import { catalogGate } from './catalog-gate.ts';
import { snapshotCatalog, readCatalog, checkDatabase } from '../backup/database.ts';
import { canonicalCatalog, planBackup } from '../backup/format.ts';
import { safetyBackup, type BackupFiles } from '../backup/service.ts';
import { recoverInterrupted } from '../backup/recovery.ts';
export async function migratePriceHistory(db: Database, files: BackupFiles, snapshot: () => Promise<string>) {
    const v = (await db.getFirstAsync<{
        user_version: number;
    }>('PRAGMA user_version'))?.user_version;
    if (v === 6) {
        await checkDatabase(db);
        return;
    }
    if (v !== 5)
        throw Error('Migração do histórico requer banco v5 íntegro.');
    const gate = catalogGate(db);
    if (gate.getSnapshot().fault || await files.journal.read() !== null)
        throw Error('Resolva a recuperação pendente antes de atualizar.');
    return gate.exclusive('Preparando atualização segura do histórico…', async () => {
        const before = await snapshotCatalog(db), portable = await safetyBackup(before, files, {}), raw = await snapshot();
        if (!/^wish-pre-v6-[a-f0-9-]{36}\.db$/.test(raw))
            throw Error('Snapshot anterior não confirmado.');
        // Prove that the empty v2 history fits before any schema mutation.
        await planBackup({ ...before, series: [], events: [] }, files.readPhoto, files.hash);
        await db.withTransactionAsync(async () => { if (canonicalCatalog(await readCatalog(db)) !== canonicalCatalog(before))
            throw Error('Catálogo mudou durante a preparação. Tente novamente.'); await addHistorySchema(db); await db.runAsync("INSERT INTO app_settings(key,value) VALUES('pre_v6_backup_name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", raw); await db.runAsync("INSERT INTO app_settings(key,value) VALUES('pre_v6_portable_name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", portable); const after = await readCatalog(db), { series, events, ...legacy } = after; if (series?.length || events?.length || canonicalCatalog(legacy) !== canonicalCatalog(before))
            throw Error('A atualização não preservou o catálogo.'); });
        await checkDatabase(db);
        const after = await readCatalog(db);
        if (after.series === undefined || after.events === undefined)
            throw Error('Atualização ainda não confirmada; snapshots preservados.');
        return { raw, portable };
    });
}
export async function initializeCatalogue(db: Database, files: BackupFiles, snapshots: {
    legacy: () => Promise<string>;
    history: () => Promise<string>; alerts?:()=>Promise<string>;
}) { const v = (await db.getFirstAsync<{
    user_version: number;
}>('PRAGMA user_version'))?.user_version ?? 0; if (v > 7)
    throw Error('Banco criado por versão mais recente do Wish.');
    // Connection settings must also be applied when no migration is needed.
    await db.execAsync('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
    if((await db.getFirstAsync<{foreign_keys:number}>('PRAGMA foreign_keys'))?.foreign_keys!==1)throw Error('Não foi possível ativar a integridade de referências do catálogo.');
    if (v < 6)
    await migrate(db, snapshots.legacy); const recovery = await recoverInterrupted(db, files); if (recovery === 'blocked')
    return; if(v<7)await migratePriceHistory(db, files, snapshots.history); if(snapshots.alerts)await migratePriceAlerts(db,files,snapshots.alerts); await readCatalog(db); }
