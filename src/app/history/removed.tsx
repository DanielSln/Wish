import { useCallback, useState } from 'react';
import { router, useFocusEffect } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import { useProducts } from '@/data/use-products';
import type { Product } from '@/domain/product';
import { Button, useUI } from '@/components/ui';
export default function RemovedHistory() { const repo = useProducts(), { styles } = useUI(), [items, setItems] = useState<Product[]>([]), [error, setError] = useState(''); useFocusEffect(useCallback(() => { let active = true; repo.removedHistory().then(v => { if (active)
    setItems(v); }).catch(() => { if (active)
    setError('Não foi possível consultar os registros removidos.'); }); return () => { active = false; }; }, [repo])); return <ScrollView style={styles.page} contentContainerStyle={styles.content}><Text style={styles.heading}>Históricos de desejos removidos</Text><Text style={styles.body}>Consulta somente leitura. Nenhum desejo será restaurado.</Text>{!!error && <Text style={styles.error}>{error}</Text>}{!items.length && <Text style={styles.body}>Nenhum histórico de desejo removido.</Text>}{items.map(p => <Button key={p.id} title={p.name} variant="secondary" onPress={() => router.push({ pathname: '/history/[id]', params: { id: p.id } })}/>)}</ScrollView>; }
