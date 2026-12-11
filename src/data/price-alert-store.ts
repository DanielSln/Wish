import type { Database } from './migrations.ts';
import type { Product } from '../domain/product.ts';
import type { Offer } from '../domain/offers.ts';
import type { PriceEvent, PriceSeries } from '../domain/price-history.ts';
import { historyDate } from '../domain/price-history.ts';
import { alertColumns, alertStateColumns, validateAlertInput, alertCandidates, candidateSemantic, type AlertInput, type PriceAlert, type AlertState } from '../domain/price-alerts.ts';
import { readCatalog } from '../backup/database.ts';
import { catalogGate } from './catalog-gate.ts';
import { historyNotifications } from './history-notifications.ts';
type Hash = (b: Uint8Array) => Promise<string>;
const activeSchema = async (db: Database) => (await db.getFirstAsync<{
    user_version: number;
}>('PRAGMA user_version'))?.user_version === 7;
export async function alertTransaction<T>(db: Database, work: () => Promise<T>) { for (let i = 0;; i++) {
    try {
        await db.execAsync('BEGIN IMMEDIATE');
        break;
    }
    catch (e) {
        if (i === 2 || !/busy|locked/i.test(String(e)))
            throw e;
        await new Promise(r => setTimeout(r, (i + 1) * 10));
    }
} try {
    const result = await work();
    await db.execAsync('COMMIT');
    return result;
}
catch (e) {
    try {
        await db.execAsync('ROLLBACK');
    }
    catch {
        catalogGate(db).quarantine();
        throw Error('Resultado do alerta não confirmado. Reabra o aplicativo antes de continuar.');
    }
    throw e;
} }
export async function reconcileAlertRows(db: Database, hash: Hash, now: () => string, productId?: string, force = false) {
    const alerts = await db.getAllAsync<PriceAlert>('SELECT * FROM price_alerts' + (productId ? ' WHERE product_id=?' : ''), ...(productId ? [productId] : []));
    const states=new Map((await db.getAllAsync<AlertState>('SELECT s.* FROM price_alert_state s JOIN price_alerts a ON a.id=s.alert_id'+(productId?' WHERE a.product_id=?':''),...(productId?[productId]:[]))).map(s=>[s.alert_id,s]));
    const time = now();
    if (!historyDate(time))
        throw Error('Data do alerta inválida.');
    for (const a of alerts) {
        const old=states.get(a.id);
        if (!old)
            throw Error('Estado do alerta ausente.');
        // A clean disabled policy has no candidate to refresh; retain acknowledgement.
        if(!old.dirty&&!old.silent&&old.policy_revision===a.revision&&old.status==='disabled'&&(!a.enabled||a.deleted_at))continue;
        if (!force && !old.dirty)
            continue;
        const p = await db.getFirstAsync<Product>('SELECT * FROM products WHERE id=?', a.product_id);
        if (!p)
            throw Error('Desejo do alerta ausente.');
        const eligible=!!a.enabled&&!a.deleted_at&&!p.deleted_at&&p.status==='pending';
        const offers = eligible?await db.getAllAsync<Offer>('SELECT * FROM product_offers WHERE product_id=?', p.id):[], series = eligible?await db.getAllAsync<PriceSeries>('SELECT * FROM price_series WHERE product_id=?', p.id):[], events = eligible?await db.getAllAsync<PriceEvent>('SELECT e.* FROM price_events e JOIN price_series s ON s.id=e.series_id WHERE s.product_id=?', p.id):[];
        const candidate = a.enabled && !a.deleted_at && !p.deleted_at && p.status === 'pending' ? alertCandidates(a, p, offers, series, events)[0] : undefined;
        const fingerprint = candidate ? await hash(new TextEncoder().encode(candidateSemantic(a, candidate))) : null, status = !a.enabled || a.deleted_at ? 'disabled' : p.deleted_at || p.status === 'purchased' ? 'suspended' : !candidate ? 'no_offer' : candidate.value <= a.target_cents ? 'reached' : 'above', ack = old.silent && fingerprint ? fingerprint : old.acknowledged_fingerprint;
        const state: AlertState = { alert_id: a.id, policy_revision: a.revision, rule_version: 1, status, offer_id: candidate?.offer?.id ?? null, series_id: candidate?.series.id ?? null, event_id: candidate?.event.id ?? null, candidate_cents: candidate?.value ?? null, fingerprint, acknowledged_fingerprint: ack, pending: status === 'reached' && fingerprint !== ack ? 1 : 0, dirty: 0, silent: 0, evaluated_at: time };
        await db.runAsync('UPDATE price_alert_state SET ' + alertStateColumns.slice(1).map(k => k + '=?').join(',') + ' WHERE alert_id=?', ...alertStateColumns.slice(1).map(k => state[k]), a.id);
    }
}
export function alertMethods(db: Database, uuid: () => string, now: () => string, hash?: Hash) {
    const requireHash = () => { if (!hash)
        throw Error('Verificação do alerta indisponível.'); return hash; };
    return {
        async reconcileAlerts() { if (!await activeSchema(db))
            return; await alertTransaction(db, async () => { await reconcileAlertRows(db, requireHash(), now, undefined, true); await readCatalog(db); }); historyNotifications(db).emit(); },
        async alerts(productId?: string) { if (!await activeSchema(db))
            return []; return alertTransaction(db, async () => { await reconcileAlertRows(db, requireHash(), now, productId); await readCatalog(db); const alerts = await db.getAllAsync<PriceAlert>('SELECT * FROM price_alerts' + (productId ? ' WHERE product_id=?' : ' ORDER BY updated_at DESC,id'), ...(productId ? [productId] : [])); return Promise.all(alerts.map(async (a) => ({ alert: a, state: (await db.getFirstAsync<AlertState>('SELECT * FROM price_alert_state WHERE alert_id=?', a.id))! }))); }); },
        async saveAlert(productId: string, input: AlertInput, expectedRevision: number) { if (!await activeSchema(db))
            throw Error('Alertas requerem SQLite v7.'); validateAlertInput(input); const result = await alertTransaction(db, async () => { const p = await db.getFirstAsync<Product>('SELECT * FROM products WHERE id=? AND deleted_at IS NULL', productId); if (!p)
            throw Error('Desejo não disponível.'); const old = await db.getFirstAsync<PriceAlert>('SELECT * FROM price_alerts WHERE product_id=?', productId); if ((old?.revision ?? 0) !== expectedRevision)
            throw Error('O alerta foi alterado. Reabra a configuração.'); if (old && (['target_cents', 'enabled', 'source', 'allow_common', 'allow_pix', 'allow_coupon', 'allow_pix_coupon', 'allow_other', 'shipping_policy'] as const).every(k => old[k] === input[k]))
            return old.id; const time = now(); if (!historyDate(time))
            throw Error('Data do alerta inválida.'); const a: PriceAlert = { ...input, id: old?.id ?? uuid(), product_id: productId, revision: (old?.revision ?? 0) + 1, created_at: old?.created_at ?? time, updated_at: time, deleted_at: null }; await db.runAsync('INSERT INTO price_alerts(' + alertColumns.join(',') + ') VALUES(' + alertColumns.map(() => '?').join(',') + ') ON CONFLICT(id) DO UPDATE SET ' + alertColumns.filter(k => k !== 'id' && k !== 'created_at').map(k => k + '=excluded.' + k).join(','), ...alertColumns.map(k => a[k])); if (old)
            await db.runAsync("UPDATE price_alert_state SET policy_revision=?,dirty=1 WHERE alert_id=?", a.revision, a.id);
        else
            await db.runAsync("INSERT INTO price_alert_state(alert_id,policy_revision,rule_version,status,offer_id,series_id,event_id,candidate_cents,fingerprint,acknowledged_fingerprint,pending,dirty,silent,evaluated_at) VALUES(?,?,1,'pending',NULL,NULL,NULL,NULL,NULL,NULL,0,1,0,NULL)", a.id, a.revision); await reconcileAlertRows(db, requireHash(), now, productId, true); await readCatalog(db); return a.id; }); historyNotifications(db).emit(); return result; },
        async acknowledgeAlert(id: string, expectedFingerprint: string, expectedRevision: number) { if (!await activeSchema(db))
            throw Error('Alertas requerem SQLite v7.'); await alertTransaction(db, async () => { const a = await db.getFirstAsync<PriceAlert>('SELECT * FROM price_alerts WHERE id=?', id); if (!a || a.revision !== expectedRevision)
            throw Error('O alerta mudou. Reabra a lista.'); await reconcileAlertRows(db, requireHash(), now, a.product_id, true); const s = await db.getFirstAsync<AlertState>('SELECT * FROM price_alert_state WHERE alert_id=?', id); if (s?.status !== 'reached' || s.fingerprint !== expectedFingerprint)
            throw Error('O preço elegível mudou. Reabra o alerta.'); await db.runAsync('UPDATE price_alert_state SET acknowledged_fingerprint=fingerprint,pending=0 WHERE alert_id=?', id); await readCatalog(db); }); historyNotifications(db).emit(); }
    };
}
