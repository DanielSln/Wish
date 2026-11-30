import {readCatalog} from '../backup/database.ts';
import { historyNotifications } from './history-notifications.ts';
import { catalogGate } from './catalog-gate.ts';
import type { Database } from './migrations.ts';
import type { Product, ProductInput } from '../domain/product.ts';
import type { Offer, OfferInput } from '../domain/offers.ts';
import { offerDetails } from '../domain/offer-details.ts';
import { HISTORY_LIMITS, historyDate, historyUuid, parsePriceContext, validateHistory, type CaptureOptions, type PriceContext, type PriceEvent, type PriceSeries } from '../domain/price-history.ts';
type Hash = (bytes: Uint8Array) => Promise<string>;
type Base = {
    save(input: ProductInput, id?: string): Promise<string>;
    saveOffer(productId: string, input: OfferInput, id?: string): Promise<unknown>;
    removeOffer(productId: string, id: string): Promise<void>;
    remove(id: string): Promise<unknown>;
};
export async function readHistory(db: Database) { return { series: await db.getAllAsync<PriceSeries>('SELECT * FROM price_series ORDER BY id'), events: await db.getAllAsync<PriceEvent>('SELECT * FROM price_events ORDER BY record_order') }; }
export function withPriceHistory<T extends Base>(db: Database, base: T, uuid: () => string, now: () => string, hasher?: Hash) {
    const version = async () => (await db.getFirstAsync<{
        user_version: number;
    }>('PRAGMA user_version'))?.user_version;
    const hash = async (value: unknown) => { if (!hasher)
        throw Error('Não foi possível verificar a operação de histórico.'); return hasher(new TextEncoder().encode(JSON.stringify(value))); };
    const product = (id: string) => db.getFirstAsync<Product>('SELECT * FROM products WHERE id=?', id);
    const offer = (id: string) => db.getFirstAsync<Offer>('SELECT * FROM product_offers WHERE id=?', id);
    async function budget() { const h = await readHistory(db); if (h.series.length > HISTORY_LIMITS.series || h.events.length > HISTORY_LIMITS.events || new TextEncoder().encode(JSON.stringify(h)).length > HISTORY_LIMITS.bytes)
        throw Error('Capacidade do histórico atingida. A alteração foi desfeita; nenhum evento foi apagado.'); }
    async function transaction<R>(command: unknown, opts: CaptureOptions, work: (operation: {
        id: string;
        hash: string;
        index: number;
    }) => Promise<R>, replay: (events: PriceEvent[]) => Promise<R>) {
        const id = opts.operationId ?? uuid(), signature = await hash(command);
        if (!historyUuid(id) || !/^[a-f0-9]{64}$/.test(signature))
            throw Error('Identificação de operação inválida.');
        let result: R | undefined, changed = false;
        // BEGIN IMMEDIATE serializes writers across SQLite connections; the catalogue gate
        // serializes this connection. Busy never falls back to a nontransactional write.
        for (let attempt = 0;; attempt++) {
            try {
                await db.execAsync('BEGIN IMMEDIATE');
                break;
            }
            catch (e) {
                if (attempt >= 2 || !/busy|locked/i.test(e instanceof Error ? e.message : String(e)))
                    throw e;
                await new Promise(r => setTimeout(r, 10 * (attempt + 1)));
            }
        }
        try {
            const existing = await db.getAllAsync<PriceEvent>('SELECT * FROM price_events WHERE operation_id=? ORDER BY event_index', id);
            if (existing.length) {
                if (existing.some(e => e.operation_hash !== signature))
                    throw Error('Identificador de operação já utilizado com outros dados.');
                result = await replay(existing);
            }
            else {
                const op = { id, hash: signature, index: 0 };
                result = await work(op);
                changed = op.index > 0;
                await budget(); if(await version()===7)await readCatalog(db);
            }
            await db.execAsync('COMMIT');
        }
        catch (e) {
            try {
                await db.execAsync('ROLLBACK');
            }
            catch {
                catalogGate(db).quarantine();
                throw Error('Resultado da gravação não confirmado. Reabra o aplicativo antes de continuar.');
            }
            throw e;
        }
        if (changed)
            historyNotifications(db).emit();
        return result!;
    }
    async function series(p: Product, o: Offer | null, options: CaptureOptions, op: string) { const d = o ? offerDetails(o.condition) : null; const type = options.condition ?? (o && options.confirmed ? (o.conditional ? 'other' : 'common') : 'unknown'); const seller = (options.seller ?? '').trim(); const variant = (options.variant ?? '').trim(), unit = (options.unit ?? '').trim(); const terms=options.conditionText ?? d?.text ?? '';
        if(o?.conditional && type==='common')throw Error('Este preço depende de uma condição. Selecione PIX, cupom ou outra condição.');
        const confirmed = !!options.confirmed && type !== 'unknown' && !!seller && !!variant && !!unit && (!['coupon','pix_coupon','other'].includes(type)||!!terms.trim()); const context: PriceContext = { product_name: p.name, product_url: p.original_url, store: o?.store ?? p.store, url: o?.url ?? p.original_url, seller, variant, unit, condition_type: type, condition_text: terms, shipping: d?.shipping ?? null, availability: d?.availability ?? 'unknown', currency: 'BRL', confirmation: confirmed ? 'confirmed' : 'unknown', nonce: confirmed ? '' : op }; parsePriceContext(JSON.stringify(context)); const key = await hash(context); const found = await db.getFirstAsync<PriceSeries>("SELECT * FROM price_series WHERE product_id=? AND scope=? AND COALESCE(offer_id,'')=? AND context_key=?", p.id, o ? 'offer' : 'reference', o?.id ?? '', key); if (found) {
        if (found.context !== JSON.stringify(context))
            throw Error('Contexto histórico divergente.');
        return found;
    } const row: PriceSeries = { id: uuid(), product_id: p.id, offer_id: o?.id ?? null, scope: o ? 'offer' : 'reference', context_key: key, context: JSON.stringify(context) }; await db.runAsync('INSERT INTO price_series(id,product_id,offer_id,scope,context_key,context) VALUES (?,?,?,?,?,?)', row.id, row.product_id, row.offer_id, row.scope, row.context_key, row.context); return row; }
    async function append(s: PriceSeries, kind: PriceEvent['kind'], price: number | null, opts: CaptureOptions, op: {
        id: string;
        hash: string;
        index: number;
    }, target: string | null = null) { const last = await db.getFirstAsync<PriceEvent>('SELECT * FROM price_events ORDER BY record_order DESC LIMIT 1'); const seq = await db.getFirstAsync<{
        n: number;
    }>('SELECT COALESCE(MAX(sequence),0) AS n FROM price_events WHERE series_id=?', s.id); const time = now(); if (!historyDate(time))
        throw Error('Data de registro inválida.'); const row: PriceEvent = { id: uuid(), series_id: s.id, sequence: (seq?.n ?? 0) + 1, record_order: (last?.record_order ?? 0) + 1, kind, price_cents: price, captured_at: time, origin: opts.origin ?? 'unknown', operation_id: op.id, event_index: op.index++, operation_hash: op.hash, target_id: target, clock_anomaly: last && time < last.captured_at ? 1 : 0 }; await db.runAsync('INSERT INTO price_events(id,series_id,sequence,record_order,kind,price_cents,captured_at,origin,operation_id,event_index,operation_hash,target_id,clock_anomaly) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)', row.id, row.series_id, row.sequence, row.record_order, row.kind, row.price_cents, row.captured_at, row.origin, row.operation_id, row.event_index, row.operation_hash, row.target_id, row.clock_anomaly); return row.id; }
    async function ending(p: Product, o: Offer | null, kind: PriceEvent['kind'], opts: CaptureOptions, op: {
        id: string;
        hash: string;
        index: number;
    }) { let rows = await db.getAllAsync<PriceSeries>(o ? 'SELECT * FROM price_series WHERE offer_id=?' : kind === 'product_removed' ? 'SELECT * FROM price_series WHERE product_id=?' : "SELECT * FROM price_series WHERE product_id=? AND scope='reference'", o?.id ?? p.id); if (!rows.length)
        rows = [await series(p, o, opts, op.id)]; for (const row of rows)
        await append(row, kind, null, opts, op); }
    return { ...base,
        async save(input: ProductInput, id?: string, opts: CaptureOptions = {}) { if ((await version()??0) < 6)
            return base.save(input, id); return transaction(['save', id ?? null, input, opts], opts, async (op) => { const before = id ? await product(id) : null; const effective = before && opts.priceTouched === false ? { ...input, price_cents: before.price_cents } : input; const saved = await base.save(effective, id), after = (await product(saved))!; if (!before && after.price_cents !== null || before && before.price_cents !== after.price_cents) {
            if (after.price_cents === null)
                await ending(after, null, 'clear', opts, op);
            else
                await append(await series(after, null, opts, op.id), 'price', after.price_cents, opts, op);
        } return saved; }, async (events) => (await db.getFirstAsync<PriceSeries>('SELECT * FROM price_series WHERE id=?', events[0].series_id))!.product_id); },
        async saveOffer(productId: string, input: OfferInput, id?: string, opts: CaptureOptions = {}) { if ((await version()??0) < 6)
            return base.saveOffer(productId, input, id); return transaction(['offer', productId, id ?? null, input, opts], opts, async (op) => { const before = id ? await offer(id) : null; const effective = before && opts.priceTouched === false ? { ...input, price_cents: before.price_cents } : input; const savedId = await base.saveOffer(productId, effective, id); const after = typeof savedId === 'string' ? await offer(savedId) : null; if (!after)
            throw Error('Oferta não confirmada.'); if (!before || ['store', 'url', 'condition', 'conditional', 'price_cents'].some(k => before[k as keyof Offer] !== after[k as keyof Offer]))
            await append(await series((await product(productId))!, after, opts, op.id), 'price', after.price_cents, opts, op); }, async () => { }); },
        async removeOffer(productId: string, id: string, opts: CaptureOptions = {}) { if ((await version()??0) < 6)
            return base.removeOffer(productId, id); return transaction(['removeOffer', productId, id, opts], opts, async (op) => { const before = await offer(id); await base.removeOffer(productId, id); if (before)
            await ending((await product(productId))!, before, 'offer_removed', opts, op); }, async () => { }); },
        async remove(id: string, opts: CaptureOptions = {}) { if ((await version()??0) < 6)
            return base.remove(id); return transaction(['remove', id, opts], opts, async (op) => { const before = await product(id); if (!before || before.deleted_at)
            throw Error('Produto não disponível.'); const result = await base.remove(id); await ending(before, null, 'product_removed', opts, op); return result; }, async () => undefined); },
        history: async (productId: string) => { if ((await version()??0) < 6)
            return { series: [], events: [] }; const series = await db.getAllAsync<PriceSeries>('SELECT * FROM price_series WHERE product_id=? ORDER BY id', productId); const events = await db.getAllAsync<PriceEvent>('SELECT e.* FROM price_events e JOIN price_series s ON s.id=e.series_id WHERE s.product_id=? ORDER BY e.record_order DESC', productId); return { series, events }; },
        historyProduct: product,
        removedHistory: () => db.getAllAsync<Product>('SELECT p.* FROM products p WHERE p.deleted_at IS NOT NULL AND EXISTS(SELECT 1 FROM price_series s WHERE s.product_id=p.id) ORDER BY p.deleted_at DESC,p.id'),
        async recordPrice(productId: string, offerId: string | null, opts: CaptureOptions) { if ((await version()??0) < 6)
            throw Error('Histórico requer SQLite v6.'); return transaction(['record', productId, offerId, opts], opts, async (op) => { const p = await product(productId), o = offerId ? await offer(offerId) : null; if (!p || p.deleted_at || offerId && (!o || o.deleted_at || o.product_id !== p.id))
            throw Error('Produto/oferta não disponível.'); const value = o?.price_cents ?? p.price_cents; if (value === null)
            throw Error('Não há preço atual para registrar.'); if (opts.expectedPrice !== undefined && opts.expectedPrice !== value)
            throw Error('O preço mudou. Reabra o registro antes de confirmar.'); return append(await series(p, o, opts, op.id), 'price', value, opts, op); }, async (events) => events[0].id); },
        async voidPrice(productId: string, eventId: string, opts: CaptureOptions = {}) { if ((await version()??0) < 6)
            throw Error('Histórico requer SQLite v6.'); return transaction(['void', productId, eventId, opts], opts, async (op) => { const e = await db.getFirstAsync<PriceEvent>('SELECT e.* FROM price_events e JOIN price_series s ON s.id=e.series_id WHERE e.id=? AND s.product_id=?', eventId, productId); if (!e || e.kind !== 'price' || await db.getFirstAsync('SELECT id FROM price_events WHERE target_id=?', eventId))
            throw Error('Registro não pode ser anulado.'); const s = (await db.getFirstAsync<PriceSeries>('SELECT * FROM price_series WHERE id=?', e.series_id))!; return append(s, 'void', null, { ...opts, origin: 'manual' }, op, eventId); }, async (events) => events[0].id); },
        validateHistory: async () => { const h = await readHistory(db); await validateHistory(h.series, h.events, await db.getAllAsync('SELECT id FROM products'), await db.getAllAsync('SELECT id,product_id FROM product_offers'), hasher); }
    };
}
