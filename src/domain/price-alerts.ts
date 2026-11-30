import type { Product } from './product.ts';
import type { Offer } from './offers.ts';
import { compareOffers, variantConflicts } from './offer-comparison.ts';
import { offerDetails, conditionalText, installmentOnly } from './offer-details.ts';
import { historyUuid, historyDate, parsePriceContext, type PriceEvent, type PriceSeries } from './price-history.ts';
export const ALERT_LIMITS = { count: 10000, bytes: 4 * 1024 * 1024 };
export const alertColumns = ['id', 'product_id', 'target_cents', 'enabled', 'source', 'allow_common', 'allow_pix', 'allow_coupon', 'allow_pix_coupon', 'allow_other', 'shipping_policy', 'revision', 'created_at', 'updated_at', 'deleted_at'] as const;
export const alertStateColumns = ['alert_id', 'policy_revision', 'rule_version', 'status', 'offer_id', 'series_id', 'event_id', 'candidate_cents', 'fingerprint', 'acknowledged_fingerprint', 'pending', 'dirty', 'silent', 'evaluated_at'] as const;
export type PriceAlert = {
    id: string;
    product_id: string;
    target_cents: number;
    enabled: number;
    source: 'offers' | 'reference';
    allow_common: number;
    allow_pix: number;
    allow_coupon: number;
    allow_pix_coupon: number;
    allow_other: number;
    shipping_policy: 'product' | 'total';
    revision: number;
    created_at: string;
    updated_at: string;
    deleted_at: string | null;
};
export type AlertInput = Pick<PriceAlert, 'target_cents' | 'enabled' | 'source' | 'allow_common' | 'allow_pix' | 'allow_coupon' | 'allow_pix_coupon' | 'allow_other' | 'shipping_policy'>;
export type AlertStatus = 'pending' | 'disabled' | 'suspended' | 'no_offer' | 'above' | 'reached';
export type AlertState = {
    alert_id: string;
    policy_revision: number;
    rule_version: number;
    status: AlertStatus;
    offer_id: string | null;
    series_id: string | null;
    event_id: string | null;
    candidate_cents: number | null;
    fingerprint: string | null;
    acknowledged_fingerprint: string | null;
    pending: number;
    dirty: number;
    silent: number;
    evaluated_at: string | null;
};
export type AlertCandidate = {
    offer: Offer | null;
    series: PriceSeries;
    event: PriceEvent;
    value: number;
    context: ReturnType<typeof parsePriceContext>;
};
const flag = (x: unknown) => x === 0 || x === 1, cent = (x: unknown) => Number.isSafeInteger(x) && Number(x) >= 0 && Number(x) <= 99999999999;
const digest = (x: unknown) => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
export function validateAlertInput(a: AlertInput) { if (!cent(a.target_cents) || a.target_cents <= 0 || !flag(a.enabled) || !['offers', 'reference'].includes(a.source) || !['product', 'total'].includes(a.shipping_policy) || (['allow_common', 'allow_pix', 'allow_coupon', 'allow_pix_coupon', 'allow_other'] as const).some(k => !flag(a[k])) || ![a.allow_common, a.allow_pix, a.allow_coupon, a.allow_pix_coupon, a.allow_other].some(Boolean))
    throw Error('Informe um alvo positivo e pelo menos uma condição permitida.'); }
export function validateAlerts(alerts: PriceAlert[], states: AlertState[], products: {
    id: string;
}[], offers: {
    id: string;
    product_id: string;
}[], series: PriceSeries[], events: PriceEvent[], signal?: AbortSignal) {
    if (!Array.isArray(alerts) || !Array.isArray(states) || alerts.length > ALERT_LIMITS.count || states.length !== alerts.length || new TextEncoder().encode(JSON.stringify({ alerts, alert_states: states })).length > ALERT_LIMITS.bytes)
        throw Error('Alertas excedem a capacidade segura (10.000 e 4 MiB).');
    const p = new Set(products.map(x => x.id)), o = new Map(offers.map(x => [x.id, x.product_id])), ss = new Map(series.map(x => [x.id, x])), ee = new Map(events.map(x => [x.id, x])), ids = new Map<string, PriceAlert>(), prod = new Set<string>(), seen = new Set<string>();
    for (const a of alerts) {
        if (signal?.aborted)
            throw Error('Operação cancelada.');
        if (!a || Object.keys(a).sort().join() !== [...alertColumns].sort().join() || !historyUuid(a.id) || ids.has(a.id) || !p.has(a.product_id) || prod.has(a.product_id) || !Number.isSafeInteger(a.revision) || a.revision < 1 || !historyDate(a.created_at) || !historyDate(a.updated_at) || a.deleted_at !== null && !historyDate(a.deleted_at))
            throw Error('Configuração de alerta inválida.');
        validateAlertInput(a);
        ids.set(a.id, a);
        prod.add(a.product_id);
    }
    for (const s of states) {
        const a = ids.get(s?.alert_id), row = ss.get(s?.series_id ?? ''), e = ee.get(s?.event_id ?? '');
        if (!s || !a || seen.has(s.alert_id) || Object.keys(s).sort().join() !== [...alertStateColumns].sort().join() || s.policy_revision !== a.revision || s.rule_version !== 1 || !['pending', 'disabled', 'suspended', 'no_offer', 'above', 'reached'].includes(s.status) || ![s.pending, s.dirty, s.silent].every(flag) || s.evaluated_at !== null && !historyDate(s.evaluated_at) || s.candidate_cents !== null && !cent(s.candidate_cents) || [s.fingerprint, s.acknowledged_fingerprint].some(x => x !== null && !digest(x)) || s.offer_id !== null && o.get(s.offer_id) !== a.product_id || s.series_id !== null && (!row || row.product_id !== a.product_id || row.offer_id !== s.offer_id) || s.event_id !== null && (!e || e.series_id !== s.series_id || e.kind !== 'price') || s.pending === 1 && (s.status !== 'reached' || !s.fingerprint) || ['above', 'reached'].includes(s.status) && (!row || !e || s.fingerprint === null || s.candidate_cents === null) || !['above', 'reached'].includes(s.status) && (s.offer_id !== null || s.series_id !== null || s.event_id !== null || s.fingerprint !== null || s.candidate_cents !== null))
            throw Error('Estado de alerta inválido.');
        seen.add(s.alert_id);
    }
}
// Only the latest observation of a live source may establish an eligible candidate.
// An annulled latest observation never falls back to an older convenient value.
export function alertCandidates(a: PriceAlert, p: Product, offers: Offer[], series: PriceSeries[], events: PriceEvent[]): AlertCandidate[] {
    const classified = compareOffers(offers, p.name), allowed = new Set([...classified.normal, ...classified.conditional].map(o => o.id)), voided = new Set(events.filter(e => e.kind === 'void').map(e => e.target_id)), bySeries = new Map(series.map(s => [s.id, s]));
    const out: AlertCandidate[] = [];
    for (const o of a.source === 'reference' ? [null] : offers.filter(o => allowed.has(o.id))) {
        const d = o ? offerDetails(o.condition) : null, value = o?.price_cents ?? p.price_cents;
        if (value === null || !cent(value) || o && (o.deleted_at || d?.availability === 'unavailable'))
            continue;
        const latest = events.filter(e => { const s = bySeries.get(e.series_id); return s?.product_id === p.id && s.offer_id === (o?.id ?? null) && e.kind !== 'void'; }).sort((x, y) => y.record_order - x.record_order)[0];
        if (!latest || latest.kind !== 'price' || latest.price_cents !== value || voided.has(latest.id))
            continue;
        const s = bySeries.get(latest.series_id)!, c = parsePriceContext(s.context);
        if (c.confirmation !== 'confirmed' || c.availability === 'unavailable' || c.product_name !== p.name || c.product_url !== p.original_url || c.store !== (o?.store ?? p.store) || c.url !== (o?.url ?? p.original_url) || variantConflicts(p.name, c.variant).length || installmentOnly(c.condition_text) || o && (c.condition_text !== d?.text || c.shipping !== d?.shipping || c.availability !== d?.availability) || c.condition_type === 'unknown')
            continue;
        // Do not reinterpret text carrying an additional/different payment restriction as ordinary/PIX-only.
        const text = c.condition_text, mentionsCoupon = /\bcupom\b/i.test(text), mentionsPix = /\bpix\b/i.test(text), other = /\b(boleto|cashback|assinante|membro|prime|clube|primeira compra|aplicativo)\b/i.test(text);
        if (c.condition_type === 'common' && (o?.conditional || conditionalText(text)) || c.condition_type === 'pix' && (mentionsCoupon || other) || c.condition_type === 'coupon' && (mentionsPix || other) || c.condition_type === 'pix_coupon' && other)
            continue;
        const permission = ({ common: 'allow_common', pix: 'allow_pix', coupon: 'allow_coupon', pix_coupon: 'allow_pix_coupon', other: 'allow_other' } as const)[c.condition_type];
        if (!a[permission])
            continue;
        let total = value;
        if (a.shipping_policy === 'total') {
            if (c.shipping === null)
                continue;
            total += c.shipping;
            if (!cent(total))
                continue;
        }
        out.push({ offer: o, series: s, event: latest, value: total, context: c });
    }
    return out.sort((x, y) => x.value - y.value || (x.offer?.id ?? '').localeCompare(y.offer?.id ?? ''));
}
export function candidateSemantic(a: PriceAlert, c: AlertCandidate) { const { nonce, ...context } = c.context; void nonce; return JSON.stringify({ rule: 1, revision: a.revision, source: a.source, offer: c.offer?.id ?? null, value: c.value, context:Object.fromEntries(Object.keys(context).sort().map(k=>[k,context[k as keyof typeof context]])) }); }
