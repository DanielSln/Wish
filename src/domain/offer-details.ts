// Metadata stays inside the existing v5 condition string; backup v1 preserves it verbatim.
export type OfferDetails = {
    text: string;
    shipping: number | null;
    availability: 'unknown' | 'available' | 'unavailable';
    source: 'manual' | 'link';
};
const prefix = '[wish-offer:v1]';
export function offerDetails(condition: string): OfferDetails & {
    invalid: boolean;
} {
    const legacy = { text: condition, shipping: null, availability: 'unknown' as const, source: 'manual' as const, invalid: false };
    if (!condition.startsWith(prefix))
        return {...legacy,invalid:condition.startsWith('[wish-offer:')};
    try {
        const d = JSON.parse(condition.slice(prefix.length));
        if (!d || Object.keys(d).sort().join() !== 'availability,shipping,source,text' || typeof d.text !== 'string' || !(d.shipping === null || Number.isSafeInteger(d.shipping) && d.shipping >= 0 && d.shipping <= 99999999999) || !['unknown', 'available', 'unavailable'].includes(d.availability) || !['manual', 'link'].includes(d.source))
            throw Error();
        return { ...d, invalid: false };
    }
    catch {
        return { ...legacy, invalid: true };
    }
}
export function encodeOfferDetails(details: OfferDetails) { const value = details.source==='manual'&&details.shipping===null&&details.availability==='unknown'&&!details.text.startsWith('[wish-offer:')?details.text:prefix + JSON.stringify(details); if (value.length > 1000 || offerDetails(value).invalid)
    throw Error('Condições e informações adicionais excedem o limite de 1.000 caracteres.'); return value; }
export function conditionalText(value: string) { return /\b(pix|cupom|boleto|cashback|assinante|membro|prime|clube|primeira compra|aplicativo)\b/i.test(value); }
export function installmentOnly(value: string) { return /(?:\b\d{1,2}\s*x\s*(?:de|r\$)|\bparcelas?\s+de\b)/i.test(value) && !/\btotal\b/i.test(value); }
