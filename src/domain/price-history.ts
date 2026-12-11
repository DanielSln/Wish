export const HISTORY_LIMITS = { series: 2000, events: 20000, bytes: 8 * 1024 * 1024, context: 65536 } as const;
export type PriceOrigin = 'manual' | 'link' | 'unknown';
export type PriceCondition = 'common' | 'pix' | 'coupon' | 'pix_coupon' | 'other' | 'unknown';
export type CaptureOptions = {
    operationId?: string;
    expectedPrice?: number | null;
    priceTouched?: boolean;
    origin?: PriceOrigin;
    condition?: PriceCondition;
    conditionText?: string;
    seller?: string;
    variant?: string;
    unit?: string;
    confirmed?: boolean;
};
export type PriceContext = {
    product_name: string;
    product_url: string;
    store: string;
    url: string;
    seller: string;
    variant: string;
    unit: string;
    condition_type: PriceCondition;
    condition_text: string;
    shipping: number | null;
    availability: 'unknown' | 'available' | 'unavailable';
    currency: 'BRL';
    confirmation: 'confirmed' | 'unknown';
    nonce: string;
};
export type PriceSeries = {
    id: string;
    product_id: string;
    offer_id: string | null;
    scope: 'reference' | 'offer';
    context_key: string;
    context: string;
};
export type PriceEvent = {
    id: string;
    series_id: string;
    sequence: number;
    record_order: number;
    kind: 'price' | 'clear' | 'offer_removed' | 'product_removed' | 'void';
    price_cents: number | null;
    captured_at: string;
    origin: PriceOrigin;
    operation_id: string;
    event_index: number;
    operation_hash: string;
    target_id: string | null;
    clock_anomaly: number;
};
export const seriesColumns = ['id', 'product_id', 'offer_id', 'scope', 'context_key', 'context'] as const;
export const eventColumns = ['id', 'series_id', 'sequence', 'record_order', 'kind', 'price_cents', 'captured_at', 'origin', 'operation_id', 'event_index', 'operation_hash', 'target_id', 'clock_anomaly'] as const;
export const historyDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(s) && Number.isFinite(Date.parse(s)) && new Date(s).toISOString() === s;
export const historyUuid = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
const hashKey = (s: unknown): s is string => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
export function contextText(c: PriceContext) { return JSON.stringify(c); }
export function parsePriceContext(text: string): PriceContext {
    let c;
    try {
        c = JSON.parse(text);
    }
    catch {
        throw Error('Contexto do histórico inválido.');
    }
    const keys = ['product_name', 'product_url', 'store', 'url', 'seller', 'variant', 'unit', 'condition_type', 'condition_text', 'shipping', 'availability', 'currency', 'confirmation', 'nonce'];
    if (!c || Array.isArray(c) || Object.keys(c).sort().join() !== keys.sort().join() || new TextEncoder().encode(text).length > HISTORY_LIMITS.context)
        throw Error('Contexto do histórico inválido.');
    for (const [k, max] of [['product_name', 160], ['product_url', 8192], ['store', 160], ['url', 8192], ['seller', 160], ['variant', 160], ['unit', 160], ['condition_text', 10000]] as const)
        if (typeof c[k] !== 'string' || c[k].length > max)
            throw Error('Texto do histórico inválido.');
    for (const k of ['product_url', 'url'])
        if (c[k]) {
            let u;
            try {
                u = new URL(c[k]);
            }
            catch {
                throw Error('Link do histórico inválido.');
            }
            if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password)
                throw Error('Link do histórico inválido.');
        }
    if (!['common', 'pix', 'coupon', 'pix_coupon', 'other', 'unknown'].includes(c.condition_type) || !['confirmed', 'unknown'].includes(c.confirmation) || !['unknown', 'available', 'unavailable'].includes(c.availability) || c.currency !== 'BRL' || !(c.shipping === null || Number.isSafeInteger(c.shipping) && c.shipping >= 0 && c.shipping <= 99999999999))
        throw Error('Condição histórica inválida.');
    if (c.confirmation === 'confirmed' ? (c.nonce !== '' || c.condition_type === 'unknown' || ['coupon','pix_coupon','other'].includes(c.condition_type)&&!c.condition_text.trim() || !c.seller.trim() || !c.variant.trim() || !c.unit.trim()) : !historyUuid(c.nonce))
        throw Error('Confirmação histórica inválida.');
    return c;
}
export async function validateHistory(series: PriceSeries[], events: PriceEvent[], products: {
    id: string;
}[], offers: {
    id: string;
    product_id: string;
}[], hash?: (b: Uint8Array) => Promise<string>, signal?: AbortSignal) {
    const cancelled = () => { if (signal?.aborted)
        throw Error('Operação cancelada.'); };
    cancelled();
    if (!Array.isArray(series) || !Array.isArray(events) || series.length > HISTORY_LIMITS.series || events.length > HISTORY_LIMITS.events || new TextEncoder().encode(JSON.stringify({ series, events })).length > HISTORY_LIMITS.bytes)
        throw Error('Histórico excede a capacidade segura (2.000 séries, 20.000 eventos ou 8 MiB). Nenhum registro foi descartado.');
    const p = new Set(products.map(p => p.id)), o = new Map(offers.map(o => [o.id, o.product_id])), s = new Map<string, PriceSeries>(), keys = new Set<string>();
    for (const row of series) {
        cancelled();
        if (!row || Object.keys(row).sort().join() !== [...seriesColumns].sort().join() || !historyUuid(row.id) || s.has(row.id) || !p.has(row.product_id) || !['reference', 'offer'].includes(row.scope) || !hashKey(row.context_key) || (row.scope === 'reference' ? row.offer_id !== null : typeof row.offer_id !== 'string' || o.get(row.offer_id) !== row.product_id) || typeof row.context !== 'string')
            throw Error('Série histórica inválida.');
        parsePriceContext(row.context);
        if (hash && await hash(new TextEncoder().encode(row.context)) !== row.context_key)
            throw Error('Integridade do contexto histórico inválida.');
        const k = JSON.stringify([row.product_id, row.scope, row.offer_id, row.context_key]);
        if (keys.has(k))
            throw Error('Série histórica duplicada.');
        keys.add(k);
        s.set(row.id, row);
    }
    const voidTargets = new Map<string, number>();
    for (const e of events)
        if (e?.kind === 'void' && e.target_id)
            voidTargets.set(e.target_id, (voidTargets.get(e.target_id) ?? 0) + 1);
    let previousGlobal: PriceEvent | undefined;
    const byId = new Map<string, PriceEvent>(), orders = new Set<number>(), operations = new Map<string, string>(), opIndexes = new Set<string>(), sequences = new Map<string, number>();
    for (const e of [...events].sort((a, b) => a.record_order - b.record_order)) {
        cancelled();
        const parent = s.get(e?.series_id);
        if (!e || Object.keys(e).sort().join() !== [...eventColumns].sort().join() || !historyUuid(e.id) || byId.has(e.id) || !parent || !Number.isSafeInteger(e.sequence) || e.sequence !== (sequences.get(e.series_id) ?? 0) + 1 || !Number.isSafeInteger(e.record_order) || e.record_order !== (previousGlobal?.record_order ?? 0) + 1 || orders.has(e.record_order) || !['price', 'clear', 'offer_removed', 'product_removed', 'void'].includes(e.kind) || !historyDate(e.captured_at) || !['manual', 'link', 'unknown'].includes(e.origin) || !historyUuid(e.operation_id) || !hashKey(e.operation_hash) || !Number.isSafeInteger(e.event_index) || e.event_index < 0 || ![0, 1].includes(e.clock_anomaly))
            throw Error('Evento histórico inválido.');
        if (e.kind === 'price' ? !(Number.isSafeInteger(e.price_cents) && e.price_cents! >= (parent.scope === 'offer' ? 1 : 0) && e.price_cents! <= 99999999999) : e.price_cents !== null)
            throw Error('Preço histórico inválido.');
        if (e.kind === 'clear' && parent.scope !== 'reference' || e.kind === 'offer_removed' && parent.scope !== 'offer')
            throw Error('Operação histórica incompatível.');
        if (e.kind === 'void') {
            const target = byId.get(e.target_id ?? '');
            if (!target || target.series_id !== e.series_id || target.kind !== 'price' || voidTargets.get(target.id) !== 1)
                throw Error('Anulação histórica inválida.');
        }
        else if (e.target_id !== null)
            throw Error('Vínculo histórico inválido.');
        if (e.clock_anomaly !== (previousGlobal && e.captured_at < previousGlobal.captured_at ? 1 : 0))
            throw Error('Ordem temporal histórica inconsistente.');
        previousGlobal = e;
        if (operations.has(e.operation_id) && operations.get(e.operation_id) !== e.operation_hash)
            throw Error('Operação histórica conflitante.');
        const op = e.operation_id + ':' + e.event_index;
        if (opIndexes.has(op))
            throw Error('Operação histórica duplicada.');
        operations.set(e.operation_id, e.operation_hash);
        opIndexes.add(op);
        orders.add(e.record_order);
        sequences.set(e.series_id, e.sequence);
        byId.set(e.id, e);
        if (byId.size % 100 === 0)
            await new Promise(r => setTimeout(r, 0));
    }
    if (series.some(row => !sequences.has(row.id)))
        throw Error('Série sem eventos.');
}
export function seriesSummary(series: PriceSeries, events: PriceEvent[]) { const c = parsePriceContext(series.context), ordered = events.filter(e => e.series_id === series.id).sort((a, b) => a.sequence - b.sequence), voided = new Set(ordered.filter(e => e.kind === 'void').map(e => e.target_id)), prices = ordered.filter(e => e.kind === 'price' && !voided.has(e.id)); const comparable = c.confirmation === 'confirmed' && c.condition_type !== 'unknown' && c.availability !== 'unavailable'; const last = prices.at(-1)?.price_cents ?? null; const validTrend = comparable && prices.length >= 2 && !ordered.some(e => e.clock_anomaly) && !['clear', 'offer_removed', 'product_removed'].includes(ordered.at(-1)?.kind ?? ''); const first = prices[0]?.price_cents ?? null; return { comparable, last, min: comparable && prices.length ? Math.min(...prices.map(e => e.price_cents!)) : null, max: comparable && prices.length ? Math.max(...prices.map(e => e.price_cents!)) : null, delta: validTrend ? last! - first! : null, percent: validTrend && first !== 0 ? (last! - first!) / first! * 100 : null, prices, voided }; }
