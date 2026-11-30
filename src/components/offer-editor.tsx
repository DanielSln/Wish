import { useProducts } from '@/data/use-products';
import { parsePriceContext, type PriceCondition, type CaptureOptions } from '@/domain/price-history';
import { randomUUID } from 'expo-crypto';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Text, TextInput, Switch, View } from 'react-native';
import { fetch as expoFetch } from 'expo/fetch';
import { ImportSession } from '@/domain/import-session';
import { importProduct, linkImportPlan } from '@/services/product-import';
import { sharedLinks } from '@/services/import-links';
import { importFailureMessage } from '@/services/import-messages';
import { importPriceSummary } from '@/domain/price-presentation';
import { encodeOfferDetails, offerDetails, conditionalText, type OfferDetails } from '@/domain/offer-details';
import { storeName, variantConflicts } from '@/domain/offer-comparison';
import { validateOffer, type Offer, type OfferInput } from '@/domain/offers';
import { parsePrice, type Product } from '@/domain/product';
import { Button, Chip, TextButton, useUI } from './ui';
import { Disclosure } from './disclosure';
export function OfferEditor({ product, offer, onSave, onClose, onBusyChange, disabled }: {
    product: Product;
    offer: Offer | null;
    onSave: (input: OfferInput, capture: CaptureOptions) => Promise<void>;
    onClose: () => void;
    onBusyChange: (value: boolean) => void;
    disabled: boolean;
}) {
    const { styles: s, colors: c } = useUI(), initial = offerDetails(offer?.condition ?? '');
    const [store, setStore] = useState(offer?.store ?? ''), [price, setPrice] = useState(offer ? String(offer.price_cents / 100).replace('.', ',') : ''), [url, setUrl] = useState(offer?.url ?? ''), [condition, setCondition] = useState(initial.text), [conditional, setConditional] = useState(!!offer?.conditional), [identity, setIdentity] = useState(false), [shipping, setShipping] = useState(initial.shipping === null ? '' : String(initial.shipping / 100).replace('.', ',')), [availability, setAvailability] = useState<OfferDetails['availability']>(initial.availability), [source, setSource] = useState<OfferDetails['source']>(initial.source), [error, setError] = useState(''), [mismatch, setMismatch] = useState<string[]>([]), [candidate, setCandidate] = useState(''), [saving, setSaving] = useState(false);
    const [flow] = useState(() => new ImportSession()), state = useSyncExternalStore(flow.subscribe, flow.getSnapshot, flow.getSnapshot), lock = useRef(false), alive = useRef(true), dirty = useRef(new Set<string>());
    const conflicts = [...new Set([...mismatch, ...variantConflicts(product.name, condition)])];
    const historyOperation = useRef(randomUUID()), historyRepo = useProducts();
    const [historySeller, setHistorySeller] = useState(''), [historyUnit, setHistoryUnit] = useState(''), [historyVariant, setHistoryVariant] = useState(product.name), [historyCondition, setHistoryCondition] = useState<PriceCondition>('unknown');
    useEffect(() => { let active = true; if (offer)
        historyRepo.history(product.id).then(h => { if (!active || flow.getSnapshot().url !== offer.url)
            return; const invalid = new Set(h.events.filter(e => e.kind === 'void').map(e => e.target_id)); for (const e of h.events) {
            if (e.kind !== 'price' || invalid.has(e.id) || e.price_cents !== offer.price_cents)
                continue;
            const row = h.series.find(s => s.id === e.series_id && s.offer_id === offer.id);
            if (!row)
                continue;
            const ctx = parsePriceContext(row.context);
            if (ctx.confirmation !== 'confirmed' || ctx.store !== offer.store || ctx.url !== offer.url || ctx.product_name !== product.name || ctx.product_url !== product.original_url || ctx.condition_text !== initial.text)
                continue;
            if (!dirty.current.has('historySeller'))
                setHistorySeller(ctx.seller);
            if (!dirty.current.has('historyUnit'))
                setHistoryUnit(ctx.unit);
            if (!dirty.current.has('historyVariant'))
                setHistoryVariant(ctx.variant);
            setHistoryCondition(ctx.condition_type);
            break;
        } }).catch(() => { }); return () => { active = false; }; }, [historyRepo, product.id, product.name, product.original_url, offer, flow, initial.text]);
    const querying = ['fetching', 'reading', 'extracting'].includes(state.phase);
    useEffect(() => { alive.current = true; flow.select(offer?.url ?? ''); return () => { alive.current = false; flow.cancel(''); }; }, [flow, offer?.url]);
    function changeLink(value: string) {
        if (lock.current)
            return;
        flow.cancel('');
        const links = sharedLinks(value), selected = links.length === 1 ? links[0] : value.trim();
        flow.select(selected);
        setUrl(value);
        setCandidate('');
        setMismatch([]);
        setIdentity(false);
        setSource('manual');
        setError('');
        if (!dirty.current.has('price'))
            setPrice('');
        if (!dirty.current.has('condition'))
            setCondition('');
        if (!dirty.current.has('conditional'))
            setConditional(false);
        if (!dirty.current.has('store'))
            setStore(storeName(selected));
        if (!dirty.current.has('shipping'))
            setShipping('');
        if (!dirty.current.has('availability'))
            setAvailability('unknown');
        if (!dirty.current.has('historySeller'))
            setHistorySeller('');
        if (!dirty.current.has('historyUnit'))
            setHistoryUnit('');
        setHistoryCondition('unknown');
    }
    async function load() {
        if (querying || lock.current)
            return;
        setError('');
        const links = sharedLinks(url), selected = links.length === 1 ? links[0] : url.trim();
        flow.select(selected);
        try {
            if (!linkImportPlan(selected).automatic) {
                setError('Consulta automática indisponível nesta loja. Preencha manualmente.');
                return;
            }
        }
        catch (e) {
            setError(importFailureMessage(e));
            return;
        }
        const token = flow.begin();
        if (!token)
            return;
        try {
            const result = await importProduct(token.url, token.signal, expoFetch, stage => flow.progress(token, stage));
            if (!flow.complete(token, result) || !alive.current)
                return;
            const best = importPriceSummary(result.prices).lowest;
            setCandidate(result.product.name);
            setMismatch(variantConflicts(product.name, result.product.name));
            setSource('link');
            if (!dirty.current.has('store'))
                setStore(storeName(result.resolved_url ?? selected, result.product.store));
            if (!dirty.current.has('price'))
                setPrice(best ? String(best.price_cents / 100).replace('.', ',') : '');
            if (!dirty.current.has('condition'))
                setCondition([best?.conditional ? best.label : '', result.prices.notes, ...result.prices.warnings].filter(Boolean).join('\n'));
            if (!dirty.current.has('conditional'))
                setConditional(!!best?.conditional);
            setIdentity(false);
        }
        catch (e) {
            if (flow.fail(token, '') && alive.current)
                setError(importFailureMessage(e));
        }
    }
    async function save() {
        if (lock.current || disabled)
            return;
        lock.current = true;
        setError('');
        try {
            if (conflicts.length)
                throw Error('A oferta indica outra variante. Confira o link e as condições antes de salvar.');
            if (!identity)
                throw Error('Confirme o modelo e a variante antes de registrar a oferta.');
            const links = sharedLinks(url), link = links.length === 1 ? links[0] : url.trim();
            const details = { text: condition.trim(), shipping: parsePrice(shipping), availability, source };
            const input = { store, price_cents: parsePrice(price) ?? 0, url: link, condition: encodeOfferDetails(details), conditional: conditional || conditionalText(condition) ? 1 : 0 };
            validateOffer(input);
            flow.beginSave();
            setSaving(true);
            onBusyChange(true);
            await onSave(input, { operationId: historyOperation.current, origin: dirty.current.has('price') ? 'manual' : source, condition: input.conditional ? (['pix', 'coupon', 'pix_coupon', 'other'].includes(historyCondition) ? historyCondition : 'other') : 'common', seller: historySeller, variant: historyVariant, unit: historyUnit, confirmed: identity && !!historySeller.trim() && !!historyUnit.trim() && !!historyVariant.trim(), priceTouched: !offer || input.price_cents !== offer.price_cents });
            flow.saved();
            onClose();
        }
        catch (e) {
            if (alive.current) {
                const message = e instanceof Error ? e.message : 'Não foi possível salvar. Tente novamente.';
                flow.saveFailed('');
                setError(message);
            }
        }
        finally {
            lock.current = false;
            onBusyChange(false);
            if (alive.current)
                setSaving(false);
        }
    }
    function edited(key: string, action: () => void) { dirty.current.add(key); action(); }
    return <View style={[s.card, { gap: 10 }]}><Text style={s.heading}>{offer ? 'Editar oferta' : 'Adicionar oferta'}</Text><Text style={[s.body, { fontSize: 13 }]}>{product.name}</Text>
 <TextInput accessibilityLabel="Link HTTPS da oferta" placeholder="Cole o link da loja" placeholderTextColor={c.muted} autoCapitalize="none" autoCorrect={false} keyboardType="url" style={s.input} value={url} onChangeText={changeLink} editable={!saving}/>
 {querying ? <View style={{ gap: 4 }}><Text accessibilityLiveRegion="polite" style={s.body}>Consultando loja… Você pode preencher os campos.</Text><TextButton title="Cancelar consulta da oferta" onPress={() => flow.cancel()}/></View> : <TextButton title="Buscar oferta pelo link" disabled={saving} onPress={() => { void load(); }}/>}
 {!!state.message && <Text accessibilityLiveRegion="polite" style={s.body}>{state.message}</Text>}
 {!!candidate && <Text style={[s.body, { fontSize: 13 }]}>Produto informado pela página: {candidate}</Text>}{!!conflicts.length && <Text accessibilityRole="alert" style={s.error}>{conflicts.join(' · ')}. Confira o modelo e a variante; esta oferta não pode ser comparada com o desejo.</Text>}
 <TextInput accessibilityLabel="Loja da oferta" placeholder="Loja" placeholderTextColor={c.muted} style={s.input} value={store} onChangeText={v => edited('store', () => setStore(v))} maxLength={160} editable={!saving}/>
 <TextInput accessibilityLabel="Preço registrado em reais" placeholder="Preço total anunciado em R$" placeholderTextColor={c.muted} keyboardType="decimal-pad" style={s.input} value={price} onChangeText={v => edited('price', () => setPrice(v))} editable={!saving}/>
 <View style={s.row}><Switch accessibilityLabel="Preço depende de PIX, cupom ou condição" value={conditional || conditionalText(condition)} onValueChange={v => edited('conditional', () => setConditional(v))} disabled={saving}/><Text style={[s.body, { flex: 1 }]}>PIX, cupom ou outra condição</Text></View>
 <TextInput accessibilityLabel="Variante e condições da oferta" placeholder="Condições, variante e preço total, se houver parcelas" placeholderTextColor={c.muted} style={[s.input, { textAlignVertical: 'top' }]} multiline value={condition} onChangeText={v => edited('condition', () => setCondition(v))} maxLength={1000} editable={!saving}/>
 <Disclosure title="Frete e disponibilidade"><TextInput accessibilityLabel="Frete em reais" placeholder="Frete desconhecido (0 apenas se confirmado grátis)" placeholderTextColor={c.muted} keyboardType="decimal-pad" style={s.input} value={shipping} onChangeText={v => edited('shipping', () => setShipping(v))} editable={!saving}/><Text style={s.label}>Disponibilidade informada</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{(['unknown', 'available', 'unavailable'] as const).map(v => <Chip key={v} title={v === 'unknown' ? 'Desconhecida' : v === 'available' ? 'Disponível' : 'Indisponível'} active={availability === v} disabled={saving} onPress={() => edited('availability', () => setAvailability(v))}/>)}</View></Disclosure>
 <Disclosure title="Contexto para o histórico"><Text style={s.body}>Para comparar registros, informe o vendedor, a variante e a unidade. Campos ausentes mantêm o contexto desconhecido, sem tendência.</Text><TextInput accessibilityLabel="Vendedor da oferta para histórico" placeholder="Vendedor, se conhecido" placeholderTextColor={c.muted} value={historySeller} onChangeText={v => edited('historySeller', () => setHistorySeller(v))} style={s.input} maxLength={160} editable={!saving}/><TextInput accessibilityLabel="Variante da oferta para histórico" value={historyVariant} onChangeText={v => edited('historyVariant', () => setHistoryVariant(v))} style={s.input} maxLength={160} editable={!saving}/><TextInput accessibilityLabel="Unidade da oferta para histórico" placeholder="Unidade ou kit, se conhecido" placeholderTextColor={c.muted} value={historyUnit} onChangeText={v => edited('historyUnit', () => setHistoryUnit(v))} style={s.input} maxLength={160} editable={!saving}/></Disclosure>
 <View style={s.row}><Switch accessibilityLabel="Confirmo o mesmo produto e variante" value={identity} onValueChange={setIdentity} disabled={saving}/><Text style={[s.body, { flex: 1 }]}>Conferi produto, variante, vendedor, kit e condições.</Text></View>
 {!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<Button title={saving ? 'Salvando…' : 'Salvar registro'} disabled={saving || disabled || !!conflicts.length} onPress={() => { void save(); }}/><Button title="Cancelar" variant="secondary" disabled={saving} onPress={() => { flow.cancel(''); onClose(); }}/>
 </View>;
}
