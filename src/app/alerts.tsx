import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';
import { useProducts } from '@/data/use-products';
import { AlertResult, alertNotice } from '@/components/price-alert';
import { Button, useUI } from '@/components/ui';
export default function Alerts() { const repo = useProducts(), { styles: s } = useUI(), [rows, setRows] = useState<Awaited<ReturnType<typeof load>>>([]), [error, setError] = useState(''), [loading, setLoading] = useState(true), [more, setMore] = useState(false), [reload, setReload] = useState(0), [limit, setLimit] = useState(50); const load = useCallback(async () => { const items = await repo.alerts(); setMore(items.length > limit); return Promise.all(items.slice(0, limit).map(async (item) => ({ ...item, product: await repo.historyProduct(item.alert.product_id), history: await repo.history(item.alert.product_id) }))); }, [repo, limit]); useFocusEffect(useCallback(() => { let active = true; void reload; setLoading(true); setRows([]); load().then(v => { if (active) {
    setRows(v);
    setError('');
} }).catch(() => { if (active) {
    setRows([]);
    setError('Não foi possível carregar os alertas.');
} }).finally(() => { if (active)
    setLoading(false); }); return () => { active = false; }; }, [load, reload])); return <ScrollView style={s.page} contentContainerStyle={s.content}><Text style={s.heading}>Alertas locais</Text><Text style={s.body}>{alertNotice}</Text>{!!error && <><Text accessibilityRole="alert" style={s.error}>{error}</Text><Button title="Tentar avaliar alertas novamente" variant="secondary" onPress={()=>setReload(v=>v+1)}/></>}{loading && <Text style={s.body}>Avaliando preços salvos…</Text>}{!loading && !error && !rows.length && <Text style={s.body}>Nenhum alerta configurado. Abra um desejo para definir seu alvo.</Text>}{rows.slice(0, limit).map(row => <View key={row.alert.id} style={{ gap: 8, paddingVertical: 12 }}><Text style={s.heading}>{row.product?.name ?? 'Desejo removido'}</Text><AlertResult {...row} {...row.history} onAcknowledge={() => { void repo.acknowledgeAlert(row.alert.id, row.state.fingerprint!, row.alert.revision).then(async()=>{const fresh=await load();setRows(fresh);setError('');}).catch(e => setError(e.message)); }}/><Button title={'Abrir desejo ' + (row.product?.name ?? '')} variant="secondary" onPress={() => router.push({ pathname: row.product?.deleted_at ? '/history/[id]' : '/products/[id]', params: { id: row.alert.product_id } })}/><View style={s.divider}/></View>)}{more && <Button title="Mostrar mais alertas" variant="secondary" onPress={() => setLimit(v => v + 50)}/>}</ScrollView>; }
