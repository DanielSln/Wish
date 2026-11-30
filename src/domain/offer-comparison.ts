import type { Offer } from './offers.ts';
import { offerDetails, conditionalText, installmentOnly } from './offer-details.ts';
export function compareOffers(offers: Offer[],productName='') {
    const valid = offers.filter(o => !o.deleted_at && Number.isSafeInteger(o.price_cents) && o.price_cents > 0 && o.price_cents <= 99999999999).sort((a, b) => a.price_cents - b.price_cents || b.recorded_at.localeCompare(a.recorded_at) || a.id.localeCompare(b.id));
    const normal: Offer[] = [], conditional: Offer[] = [], unavailable: Offer[] = [], review: Offer[] = [];
    for (const o of valid) {
        const d = offerDetails(o.condition);
        if (d.invalid || installmentOnly(d.text) || variantConflicts(productName,d.text).length>0)
            review.push(o);
        else if (d.availability === 'unavailable' || /\b(esgotado|indisponível|fora de estoque)\b/i.test(d.text))
            unavailable.push(o);
        else if (o.conditional || conditionalText(d.text))
            conditional.push(o);
        else
            normal.push(o);
    }
    return { normal, conditional, unavailable, review, lowest: normal[0]?.price_cents ?? null };
}
export function storeName(url: string, fallback = '') {
    try {
        const host = new URL(url).hostname.toLowerCase();
        if(fallback.trim()&&!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(fallback.trim()))return fallback.trim();
        for (const [domain, name] of [['amazon.com.br', 'Amazon'], ['a.co', 'Amazon'], ['mercadolivre.com.br', 'Mercado Livre'], ['mercadolivre.com', 'Mercado Livre'], ['kabum.com.br', 'KaBuM!'], ['shopee.com.br', 'Shopee'], ['shope.ee', 'Shopee'], ['aliexpress.com', 'AliExpress'], ['aliexpress.us', 'AliExpress'], ['magazineluiza.com.br', 'Magalu'], ['magalu.com', 'Magalu'], ['casasbahia.com.br', 'Casas Bahia'], ['youcom.com.br', 'Youcom']])
            if (host === domain || host.endsWith('.' + domain))
                return name;
        return fallback.trim() || host;
    }
    catch {
        return fallback.trim();
    }
}
// Evidence of disagreement only; absence of disagreement is not identity verification.
export function variantConflicts(original: string, candidate: string) {
    const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const a = norm(original), b = norm(candidate);
    const reasons: string[] = [];
    const accessory=/^(?:kit de )?(?:capa|pelicula|carregador|cabo|suporte|almofada|adaptador)\b/;
    if(accessory.test(b)&&!accessory.test(a))reasons.push('Acessório em vez do produto');
    if(/^(kit|combo)\b/.test(b)&&! /^(kit|combo)\b/.test(a))reasons.push('Kit ou quantidade diferente');
    const facts = (s: string) => { const out = new Map<string, string>(); for (const m of s.matchAll(/\b(\d+(?:[.,]\d+)?)\s*(gb|tb|ml|litros?|cm|mm)\b/g)) {
        const k = m[2];
        if (out.has(k))
            out.set(k, '?');
        else
            out.set(k, m[1].replace(',', '.'));
    } for (const m of s.matchAll(/\b([a-z][a-z-]{2,})\s+(\d{1,4}(?:[a-z])?|ii|iii|iv|vi|vii|viii|ix)\b/g))
        out.set('modelo:' + m[1], ({ii:'2',iii:'3',iv:'4',vi:'6',vii:'7',viii:'8',ix:'9'} as Record<string,string>)[m[2]]??m[2]); return out; };
    const left = facts(a), right = facts(b);
    for (const [key, value] of left)
        if (value !== '?' && right.has(key) && right.get(key) !== '?' && right.get(key) !== value)
            reasons.push(key.startsWith('modelo:') ? 'Modelo/geração diferente' : 'Medida/capacidade diferente');
    const colors = ['preto', 'branco', 'azul', 'vermelho', 'verde', 'rosa', 'roxo', 'amarelo', 'cinza'];
    const ca = colors.filter(c => new RegExp('\\b' + c + '\\b').test(a)), cb = colors.filter(c => new RegExp('\\b' + c + '\\b').test(b));
    if (ca.length && cb.length && ca.join() !== cb.join())
        reasons.push('Cor diferente');
    return [...new Set(reasons)];
}
