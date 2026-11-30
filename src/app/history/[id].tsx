import { useCallback, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ScrollView, Text } from 'react-native';
import { useProducts } from '@/data/use-products';
import type { Product } from '@/domain/product';
import { PriceHistory } from '@/components/price-history';
import { useUI } from '@/components/ui';
export default function ArchivedHistory() { const { id } = useLocalSearchParams<{
    id: string;
}>(), repo = useProducts(), { styles } = useUI(), [product, setProduct] = useState<Product | null>(null), [error, setError] = useState(''); useFocusEffect(useCallback(() => { let active = true; repo.historyProduct(id).then(p => { if (active)
    setProduct(p); }).catch(() => { if (active)
    setError('Não foi possível consultar este histórico.'); }); return () => { active = false; }; }, [repo, id])); return <ScrollView style={styles.page} contentContainerStyle={styles.content}>{product ? <><Text style={styles.heading}>{product.name}</Text><PriceHistory product={product}/></> : <Text style={styles.body}>{error || 'Registro não disponível.'}</Text>}</ScrollView>; }
