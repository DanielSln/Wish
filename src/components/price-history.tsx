import { useCallback, useState, useSyncExternalStore, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { Text, TextInput, Switch, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { randomUUID } from 'expo-crypto';
import { useProducts } from '@/data/use-products';
import { historyNotifications } from '@/data/history-notifications';
import { parsePriceContext, seriesSummary, type PriceCondition, type PriceEvent, type PriceSeries } from '@/domain/price-history';
import { money, type Product } from '@/domain/product';
import type { Offer } from '@/domain/offers';
import { Disclosure } from './disclosure';
import { KeyboardDialog } from './keyboard-dialog';
import { Button, TextButton, Chip, useUI } from './ui';
const conditions: Record<PriceCondition, string> = { common: 'Comum', pix: 'PIX', coupon: 'Cupom', pix_coupon: 'PIX + cupom', other: 'Outra condição', unknown: 'Desconhecida' };
const origins = { manual: 'Manual', link: 'Por link — sem verificação independente', unknown: 'Origem desconhecida' };
const actions = { clear: 'Preço de referência removido', offer_removed: 'Oferta removida', product_removed: 'Desejo removido', void: 'Registro anulado' };
export function PriceHistory({ product }: {
    product: Product;
}) {
    const repo = useProducts(), db = useSQLiteContext(), updates = historyNotifications(db), revision = useSyncExternalStore(updates.subscribe, updates.getSnapshot, updates.getSnapshot), { styles: s, colors: c } = useUI();
    const [history, setHistory] = useState<{
        series: PriceSeries[];
        events: PriceEvent[];
    }>({ series: [], events: [] }), [offers, setOffers] = useState<Offer[]>([]), [error, setError] = useState(''), [retry, setRetry] = useState(0), [selected, setSelected] = useState('all'), [origin, setOrigin] = useState('all'), [recording, setRecording] = useState(false), [voiding, setVoiding] = useState<PriceEvent | null>(null), [busy, setBusy] = useState(false), [target, setTarget] = useState<string | null>(null), [expected, setExpected] = useState<number | null>(null), [type, setType] = useState<PriceCondition>('unknown'), [terms, setTerms] = useState(''), [seller, setSeller] = useState(''), [variant, setVariant] = useState(''), [unit, setUnit] = useState(''), [confirmed, setConfirmed] = useState(false);
    const [limit, setLimit] = useState(50), [seriesLimit, setSeriesLimit] = useState(50);
    const lock = useRef(false), operation = useRef('');
    useFocusEffect(useCallback(() => { let active = true; void revision; void retry; Promise.all([repo.history(product.id), product.deleted_at ? Promise.resolve([]) : repo.offers(product.id)]).then(([h, o]) => { if (active) {
        setHistory(h);
        setOffers(o);
        setError('');
    } }).catch(() => { if (active)
        setError('Não foi possível carregar o histórico.'); }); return () => { active = false; }; }, [repo, product.id, product.deleted_at, revision, retry]));
    const seriesById = new Map(history.series.map(row => [row.id, row])), selectedSeries = seriesById.get(selected), summary = selectedSeries ? seriesSummary(selectedSeries, history.events) : null;
    const visible = history.events.filter(e => (selected === 'all' || e.series_id === selected) && (origin === 'all' || e.origin === origin));
    const voided = new Set(history.events.filter(e => e.kind === 'void').map(e => e.target_id));
    function label(row: PriceSeries) { const ctx = parsePriceContext(row.context); return (row.scope === 'reference' ? 'Referência do desejo' : ctx.store || 'Loja não informada') + ' · ' + conditions[ctx.condition_type] + ' · ' + (ctx.confirmation === 'confirmed' ? 'contexto confirmado' : 'contexto desconhecido'); }
    function contextLabel(row: PriceSeries) { const ctx=parsePriceContext(row.context);return [ctx.store, ctx.seller ? 'Vendedor: '+ctx.seller : 'Vendedor desconhecido', ctx.variant ? 'Variante: '+ctx.variant : 'Variante desconhecida', ctx.unit ? 'Unidade: '+ctx.unit : 'Unidade desconhecida'].filter(Boolean).join(' · '); }
    function choose(id: string | null) { const o = offers.find(o => o.id === id); setTarget(id); setExpected(o?.price_cents ?? product.price_cents); setSeller(o?.store ?? product.store); setVariant(product.name); setUnit(''); setType('unknown'); setTerms(''); setConfirmed(false); }
    function openRecord() { operation.current = randomUUID(); choose(null); setError(''); setRecording(true); }
    async function record() { if (lock.current)
        return; lock.current = true; setBusy(true); setError(''); try {
        if (type !== 'unknown' && (!confirmed || !seller.trim() || !variant.trim() || !unit.trim()))
            throw Error('Confirme vendedor, variante e unidade para comparar este registro.');
        await repo.recordPrice(product.id, target, { operationId: operation.current, expectedPrice: expected, origin: 'manual', condition: type, conditionText: terms, seller, variant, unit, confirmed });
        setRecording(false);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível registrar.');
    }
    finally {
        lock.current = false;
        setBusy(false);
    } }
    async function annul() { if (!voiding || lock.current)
        return; lock.current = true; setBusy(true); setError(''); try {
        await repo.voidPrice(product.id, voiding.id, { origin: 'manual', operationId: operation.current });
        setVoiding(null);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível anular.');
    }
    finally {
        lock.current = false;
        setBusy(false);
    } }
    return <View style={{ gap: 6 }}><Disclosure title="Histórico de preços">{!!product.deleted_at && <Text style={s.body}>Desejo removido. Histórico preservado, somente leitura.</Text>}{!history.events.length ? <Text style={s.body}>Nenhum preço registrado no histórico. Dados antigos não geram observações retroativas.</Text> : <><Disclosure title="Selecionar série de preços"><TextButton title="Todos os registros" onPress={() => setSelected('all')}/>{history.series.slice(0, seriesLimit).map((row, i) => <TextButton key={row.id} title={'Série ' + (i + 1) + ' · ' + label(row)} onPress={() => setSelected(row.id)}/>)}{history.series.length > seriesLimit && <TextButton title="Mostrar mais séries" onPress={() => setSeriesLimit(v => v + 50)}/>}</Disclosure><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>{(['all', 'manual', 'link', 'unknown'] as const).map(v => <Chip key={v} title={v === 'all' ? 'Todas as origens' : v === 'manual' ? 'Manual' : v === 'link' ? 'Por link' : 'Desconhecida'} active={origin === v} onPress={() => setOrigin(v)}/>)}</View>{summary ? <View style={{ gap: 4 }}><Text style={s.label}>{selectedSeries && label(selectedSeries)}</Text><Text style={s.body}>{selectedSeries && contextLabel(selectedSeries)}</Text><Text style={s.body}>Último preço registrado: {money(summary.last)}</Text>{summary.comparable ? <><Text style={s.body}>Menor salvo: {money(summary.min)} · Maior salvo: {money(summary.max)}</Text>{summary.delta !== null && <Text style={s.body}>Variação entre registros: {money(summary.delta)}{summary.percent !== null ? ' (' + summary.percent.toFixed(2).replace('.', ',') + '%)' : ''}</Text>}</> : <Text style={s.body}>Sem contexto suficiente para calcular tendência.</Text>}</View> : <Text style={[s.body, { fontSize: 12 }]}>Selecione uma série para comparar preços do mesmo contexto. Valores salvos não são cotações atuais.</Text>}{!visible.length && <Text style={s.body}>Nenhum registro neste filtro.</Text>}{visible.slice(0, limit).map(e => { const row = seriesById.get(e.series_id)!; const ctx = parsePriceContext(row.context); return <View key={e.id} testID="price-history-event" style={{ paddingVertical: 10, gap: 4, borderBottomWidth: 1, borderBottomColor: c.border }}><Text style={s.label}>{e.kind === 'price' ? money(e.price_cents) : actions[e.kind]}</Text><Text style={s.body}>{label(row)}</Text><Text style={s.body}>{contextLabel(row)}</Text><Text style={[s.body, { fontSize: 12 }]}>{origins[e.origin]} · {new Date(e.captured_at).toLocaleString('pt-BR')} · registro {e.record_order}</Text>{!!ctx.condition_text && <Text style={s.body}>{ctx.condition_text}</Text>}{!!e.clock_anomaly && <Text style={s.body}>O relógio do aparelho estava fora de ordem; consulte a sequência dos registros.</Text>}{voided.has(e.id) ? <Text style={{ color: c.error }}>Anulado — original preservado</Text> : e.kind === 'price' && !product.deleted_at && <TextButton title={'Anular registro ' + e.record_order} disabled={busy} onPress={() => { operation.current = randomUUID(); setError(''); setVoiding(e); }}/>}</View>; })}{visible.length > limit && <TextButton title="Mostrar mais registros" onPress={() => setLimit(v => v + 50)}/>}</>}{!!error && !recording && !voiding && <><Text accessibilityRole="alert" style={s.error}>{error}</Text><TextButton title="Recarregar histórico" onPress={() => setRetry(v => v + 1)}/></>}{!product.deleted_at && <TextButton title="Registrar preço atual" disabled={busy} onPress={openRecord}/>}</Disclosure>
 <KeyboardDialog visible={recording} onClose={() => { if (!lock.current)
        setRecording(false); }}><View style={s.card}><Text style={s.heading}>Registrar preço atual</Text><Text style={s.body}>Nova observação pessoal, sem consultar a loja. Não altera o preço atual.</Text><TextButton title="Preço de referência" onPress={() => choose(null)} disabled={busy}/>{offers.map(o => <TextButton key={o.id} title={'Oferta: ' + o.store + ' · ' + money(o.price_cents)} disabled={busy} onPress={() => choose(o.id)}/>)}<Text style={s.label}>Valor que será registrado: {money(expected)}</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{(Object.keys(conditions) as PriceCondition[]).map(v => <Chip key={v} title={conditions[v]} active={type === v} disabled={busy} onPress={() => setType(v)}/>)}</View><TextInput accessibilityLabel="Vendedor do registro histórico" value={seller} onChangeText={setSeller} style={s.input} editable={!busy} placeholder="Vendedor, se conhecido" placeholderTextColor={c.muted} maxLength={160}/><TextInput accessibilityLabel="Variante do registro histórico" value={variant} onChangeText={setVariant} style={s.input} editable={!busy} maxLength={160}/><TextInput accessibilityLabel="Unidade do registro histórico" value={unit} onChangeText={setUnit} style={s.input} editable={!busy} placeholder="Unidade ou kit, se conhecido" placeholderTextColor={c.muted} maxLength={160}/><TextInput accessibilityLabel="Condições do registro histórico" value={terms} onChangeText={setTerms} style={s.input} editable={!busy} multiline maxLength={1000}/><View style={s.row}><Switch accessibilityLabel="Confirmo o contexto comparável do registro" value={confirmed} onValueChange={setConfirmed} disabled={busy}/><Text style={[s.body, { flex: 1 }]}>Conferi vendedor, variante, unidade e condições.</Text></View>{!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<Button title="Confirmar registro de preço" disabled={busy || expected === null} onPress={() => { void record(); }}/><Button title="Cancelar registro" variant="secondary" disabled={busy} onPress={() => setRecording(false)}/></View></KeyboardDialog>
 <KeyboardDialog visible={!!voiding} onClose={() => { if (!lock.current)
        setVoiding(null); }}><View style={s.card}><Text style={s.heading}>Anular este registro?</Text><Text style={s.body}>O original e sua origem serão preservados. O preço atual não será alterado. Registre um novo valor, com data atual, se precisar corrigir o preço.</Text>{!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<Button title="Confirmar anulação" disabled={busy} onPress={() => { void annul(); }}/><Button title="Cancelar anulação" variant="secondary" disabled={busy} onPress={() => setVoiding(null)}/></View></KeyboardDialog></View>;
}
