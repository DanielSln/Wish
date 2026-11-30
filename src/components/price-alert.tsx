import { useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { Linking, Text, TextInput, Switch, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useProducts } from '@/data/use-products';
import { historyNotifications } from '@/data/history-notifications';
import { type Product, money, parsePrice, isHttpUrl } from '@/domain/product';
import { type AlertInput, type PriceAlert, type AlertState } from '@/domain/price-alerts';
import { parsePriceContext, type PriceEvent, type PriceSeries } from '@/domain/price-history';
import { Button, TextButton, Chip, useUI } from './ui';
import { Disclosure } from './disclosure';
import { KeyboardDialog } from './keyboard-dialog';
export const alertNotice = 'Preços salvos por você. Sem atualização automática; confirme condições na loja.';
export const alertStatus = { pending: 'Aguardando avaliação', disabled: 'Desativado', suspended: 'Suspenso', no_offer: 'Sem preço elegível', above: 'Alvo ainda não atingido', reached: 'Preço-alvo atingido' };
const permissionNames = { allow_common: 'Comum', allow_pix: 'PIX', allow_coupon: 'Cupom', allow_pix_coupon: 'PIX + cupom', allow_other: 'Outras condições' } as const;
export function AlertResult({ alert, state, series, events, onAcknowledge }: {
    alert: PriceAlert;
    state: AlertState;
    series: PriceSeries[];
    events: PriceEvent[];
    onAcknowledge: () => void;
}) { const { styles: s } = useUI(), row = series.find(x => x.id === state.series_id), event = events.find(x => x.id === state.event_id), context = row ? parsePriceContext(row.context) : null; return <View style={{ gap: 6 }}><Text style={s.label}>{alertStatus[state.status]}</Text><Text style={s.body}>Alvo: {money(alert.target_cents)} · {alert.shipping_policy === 'total' ? 'inclui frete conhecido' : 'produto, sem frete'}</Text>{context && event && <><Text style={s.body}>Registro elegível: {money(state.candidate_cents)} · {alert.source === 'reference' ? 'Referência do desejo' : context.store}</Text><Text style={s.body}>{context.condition_type === 'common' ? 'Preço comum' : context.condition_type === 'pix_coupon' ? 'PIX + cupom' : context.condition_type === 'other' ? 'Outra condição' : context.condition_type === 'coupon' ? 'Cupom' : context.condition_type === 'pix' ? 'PIX' : 'Condição desconhecida'}{context.condition_text ? ' · ' + context.condition_text : ''}</Text><Text style={s.body}>Frete: {context.shipping === null ? 'desconhecido' : money(context.shipping)} · Estoque {context.availability === 'available' ? 'informado como disponível' : 'desconhecido'}</Text><Text style={s.body}>{event.origin === 'link' ? 'Por link, sem verificação independente' : event.origin === 'manual' ? 'Registro manual' : 'Origem desconhecida'} · {new Date(event.captured_at).toLocaleString('pt-BR')}</Text>{isHttpUrl(context.url) && <TextButton title="Abrir loja do alerta" onPress={() => { void Linking.openURL(context.url).catch(() => { }); }}/>}</>}{state.status === 'no_offer' && <Text style={s.body}>Confira a identidade e as condições em Histórico de preços → Registrar preço atual.</Text>}{state.status === 'reached' && (state.pending ? <Button title="Reconhecer alerta" variant="secondary" onPress={onAcknowledge}/> : <Text style={s.body}>Alerta reconhecido</Text>)}</View>; }
export function ProductAlert({ product }: {
    product: Product;
}) {
    const repo = useProducts(), { styles: s, colors: c } = useUI(), db = useSQLiteContext(), changes = historyNotifications(db), revision = useSyncExternalStore(changes.subscribe, changes.getSnapshot, changes.getSnapshot);
    const [item, setItem] = useState<{
        alert: PriceAlert;
        state: AlertState;
    } | null>(null), [history, setHistory] = useState<{
        series: PriceSeries[];
        events: PriceEvent[];
    }>({ series: [], events: [] }), [error, setError] = useState(''), [loading, setLoading] = useState(true), [reload, setReload] = useState(0), [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), [price, setPrice] = useState(''), [expected, setExpected] = useState(0), [input, setInput] = useState<AlertInput>({ target_cents: 0, enabled: 1, source: 'offers', allow_common: 1, allow_pix: 0, allow_coupon: 0, allow_pix_coupon: 0, allow_other: 0, shipping_policy: 'product' });
    const lock = useRef(false);
    useFocusEffect(useCallback(() => { let active = true; void product.status; void revision; void reload; setLoading(true); setItem(null); Promise.all([repo.alerts(product.id), repo.history(product.id)]).then(([items, h]) => { if (active) {
        setItem(items[0] ?? null);
        setHistory(h);
        setError('');
    } }).catch(() => { if (active) {
        setItem(null);
        setError('Não foi possível carregar o alerta.');
    } }).finally(() => { if (active)
        setLoading(false); }); return () => { active = false; }; }, [repo, product.id, product.status, revision, reload]));
    function edit() { if (lock.current || loading)
        return; const a = item?.alert; setExpected(a?.revision ?? 0); setInput(a ? { target_cents: a.target_cents, enabled: a.enabled, source: a.source, allow_common: a.allow_common, allow_pix: a.allow_pix, allow_coupon: a.allow_coupon, allow_pix_coupon: a.allow_pix_coupon, allow_other: a.allow_other, shipping_policy: a.shipping_policy } : { target_cents: 0, enabled: 1, source: 'offers', allow_common: 1, allow_pix: 0, allow_coupon: 0, allow_pix_coupon: 0, allow_other: 0, shipping_policy: 'product' }); setPrice(a ? String(a.target_cents / 100).replace('.', ',') : ''); setError(''); setEditing(true); }
    async function save() { if (lock.current)
        return; lock.current = true; setBusy(true); setError(''); try {
        await repo.saveAlert(product.id, { ...input, target_cents: parsePrice(price) ?? 0 }, expected);
        setEditing(false);
        setReload(v => v + 1);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    }
    finally {
        lock.current = false;
        setBusy(false);
    } }
    async function acknowledge() { if (!item?.state.fingerprint || lock.current)
        return; lock.current = true; try {
        await repo.acknowledgeAlert(item.alert.id, item.state.fingerprint, item.alert.revision);
        setReload(v => v + 1);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : 'Não foi possível reconhecer.');
    }
    finally {
        lock.current = false;
    } }
    return <View style={{ gap: 6 }}><Disclosure title="Alerta local de preço"><Text style={s.body}>{alertNotice}</Text>{loading ? <Text style={s.body}>Avaliando preços salvos…</Text> : item ? <AlertResult {...item} {...history} onAcknowledge={() => { void acknowledge(); }}/> : <Text style={s.body}>{error?'Estado do alerta indisponível.':'Nenhum alerta configurado. O preço desejado permanece independente.'}</Text>}{!!error && !editing && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<TextButton title={item ? 'Editar alerta local' : 'Configurar alerta local'} disabled={loading || !!error} onPress={edit}/><TextButton title="Ver todos os alertas" onPress={() => router.push('/alerts')}/></Disclosure><KeyboardDialog visible={editing} onClose={() => { if (!lock.current)
        setEditing(false); }}><View style={s.card}><Text style={s.heading}>Configurar alerta local</Text><TextInput accessibilityLabel="Preço-alvo do alerta" placeholder="Alvo em R$" placeholderTextColor={c.muted} value={price} onChangeText={setPrice} keyboardType="decimal-pad" style={s.input} editable={!busy}/><View style={s.row}><Switch accessibilityLabel="Alerta ativo" value={!!input.enabled} onValueChange={v => setInput(x => ({ ...x, enabled: v ? 1 : 0 }))} disabled={busy}/><Text style={s.body}>Ativo</Text></View><Text style={s.label}>Fonte autorizada</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}><Chip title="Ofertas salvas" active={input.source === 'offers'} disabled={busy} onPress={() => setInput(x => ({ ...x, source: 'offers' }))}/><Chip title="Referência do desejo" active={input.source === 'reference'} disabled={busy} onPress={() => setInput(x => ({ ...x, source: 'reference' }))}/></View><Text style={s.label}>Condições permitidas</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{(Object.keys(permissionNames) as (keyof typeof permissionNames)[]).map(k => <Chip key={k} title={permissionNames[k]} active={!!input[k]} disabled={busy} onPress={() => setInput(x => ({ ...x, [k]: x[k] ? 0 : 1 }))}/>)}</View><Text style={s.label}>Limite do alvo</Text><Chip title="Preço do produto, sem frete" active={input.shipping_policy === 'product'} disabled={busy} onPress={() => setInput(x => ({ ...x, shipping_policy: 'product' }))}/><Chip title="Produto com frete conhecido" active={input.shipping_policy === 'total'} disabled={busy} onPress={() => setInput(x => ({ ...x, shipping_policy: 'total' }))}/><Text style={s.body}>Frete desconhecido não é grátis. Sem confirmação pessoal de identidade e condição, o registro fica inelegível.</Text>{!!error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}<Button title={busy ? 'Salvando…' : 'Salvar alerta local'} disabled={busy} onPress={() => { void save(); }}/><Button title="Cancelar configuração do alerta" variant="secondary" disabled={busy} onPress={() => setEditing(false)}/></View></KeyboardDialog></View>;
}
