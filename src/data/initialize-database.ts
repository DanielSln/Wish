import { backupPlatform } from '@/backup/platform';
import { initializeCatalogue } from './current-database';
import { backupDatabaseAsync, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { copyVerifiedDatabase, type SnapshotDriver } from './database-snapshot';
const driver: SnapshotDriver = {
    open: name => openDatabaseAsync(name, { useNewConnection: true }),
    copy: (source, destination) => backupDatabaseAsync({ sourceDatabase: source as SQLiteDatabase, destDatabase: destination as SQLiteDatabase }),
    close: database => (database as SQLiteDatabase).closeAsync(),
};
export async function initializeDatabase(db: SQLiteDatabase) {
    await initializeCatalogue(db, backupPlatform.files, { legacy: () => copyVerifiedDatabase(db, driver, 'wish-pre-v5-' + randomUUID() + '.db'), history: () => copyVerifiedDatabase(db, driver, 'wish-pre-v6-' + randomUUID() + '.db'), alerts:()=>copyVerifiedDatabase(db,driver,'wish-pre-v7-'+randomUUID()+'.db') });
}
// Maintenance only: creates a separate recovery DB, never swaps wish.db automatically.
// Requires owner's restoration decision and closed catalogue connections.
export async function prepareRecoveryCopy(snapshotName: string) {
    if (!/^wish-pre-v[567]-[a-f0-9-]{36}\.db$/.test(snapshotName))
        throw new Error('Nome de backup inválido.');
    const snapshot = await openDatabaseAsync(snapshotName, { useNewConnection: true });
    try {
        const version = await snapshot.getFirstAsync<{
            user_version: number;
        }>('PRAGMA user_version');
        if (![1, 2, 4, 5, 6].includes(version?.user_version ?? 0))
            throw new Error('Backup anterior à v5 não encontrado.');
        return await copyVerifiedDatabase(snapshot, driver, 'wish-recovery-' + randomUUID() + '.db');
    }
    finally {
        await snapshot.closeAsync();
    }
}
