import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { useProducts } from '@/data/use-products';
import { type Offer } from '@/domain/offers';
import { compareOffers, storeName } from '@/domain/offer-comparison';
import { offerDetails } from '@/domain/offer-details';
import { remoteImageUrl } from '@/domain/image-management';
import { money, type Product } from '@/domain/product';
import { Disclosure } from './disclosure';
import { Button, TextButton, IconButton, SectionHeading, useUI } from './ui';
import { Icon } from './brand';
import { KeyboardDialog } from './keyboard-dialog';
import { ExpandableText } from './expandable-text';
import { OfferEditor } from './offer-editor';
export function ProductOffers({ product, disabled = false }: {
    product: Product;
    disabled?: boolean;
}) {
    const repo = useProducts(), { styles: s, colors: c } = useUI();
    const [offers, setOffers] = useState<Offer[]>([]), [reload, setReload] = useState(0), [loading, setLoading] = useState(true), [error, setError] = useState(''), [editing, setEditing] = useState<Offer | null | undefined>(), [removing, setRemoving] = useState<Offer | null>(null), [busy, setBusy] = useState(false);
    const lock = useRef(false);
    useFocusEffect(useCallback(() => {
        let active = true;
        setLoading(true);
        setError('');
        void reload;
        repo.offers(product.id).then(items => {
            if (active)
                setOffers(items);
        }).catch(() => {
            if (active)
                setError('Não foi possível carregar as ofertas. Tente novamente.');
        }).finally(() => {
            if (active)
                setLoading(false);
        });
        return () => { active = false; };
    }, [repo, product.id, reload]));
    async function remove() {
        if (!removing || lock.current || disabled)
            return;
        lock.current = true;
        setBusy(true);
        try {
            await repo.removeOffer(product.id, removing.id, { origin: 'manual' });
            setRemoving(null);
            setReload(v => v + 1);
        }
        catch {
            setError('Não foi possível remover a oferta. Tente novamente.');
        }
        finally {
            lock.current = false;
            setBusy(false);
        }
    }
    async function open(offer: Offer) {
        try {
            await Linking.openURL(remoteImageUrl(offer.url));
        }
        catch {
            setError('Não foi possível abrir a oferta. Confira o link HTTPS cadastrado.');
        }
    }
    const groups = compareOffers(offers, product.name), count = offers.filter(o => !o.deleted_at).length;
    function row(o: Offer) { const d = offerDetails(o.condition); return <View key={o.id} testID="saved-offer" style={{ gap: 5, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border }}><Text style={{ color: c.text, fontSize: 17, fontWeight: '700' }}>{money(o.price_cents)} · {storeName(o.url, o.store)}</Text>{groups.normal.includes(o) && o.price_cents === groups.lowest && groups.normal.length > 1 && <Text style={{ color: c.primary, fontSize: 12 }}>Melhor preço salvo</Text>}<Text style={[s.body, { fontSize: 12 }]}>{d.shipping === null ? 'Frete não informado' : d.shipping === 0 ? 'Frete grátis informado' : 'Frete informado: ' + money(d.shipping)}</Text>{!!d.text && <ExpandableText text={d.text} label="condições da oferta"/>}<Disclosure title={'Informações da oferta — ' + o.store}><Text style={[s.body, { fontSize: 12 }]}>{d.source === 'link' ? 'Adicionada por link; conferência manual.' : 'Registro manual.'} {new Date(o.recorded_at).toLocaleString('pt-BR')}</Text><Text style={s.body}>{d.availability === 'unavailable' ? 'Indisponível informado' : d.availability === 'available' ? 'Disponível informado, sem consulta atual' : 'Disponibilidade desconhecida'}</Text>{d.invalid && <Text style={s.error}>Informações adicionais incompatíveis; fora da classificação.</Text>}</Disclosure><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}><TextButton title="Ver na loja" onPress={() => { void open(o); }}/><TextButton title="Editar" disabled={disabled || busy} onPress={() => setEditing(o)}/><TextButton title="Remover" danger disabled={disabled || busy} onPress={() => { setError(''); setRemoving(o); }}/></View></View>; }
    return <View style={{ gap: 8 }}><SectionHeading title="Onde comprar" action={<IconButton label="Registrar oferta de uma loja" disabled={disabled || busy || loading} onPress={() => setEditing(null)}><Icon name="add" color={c.primary} size={22}/></IconButton>}/>{loading && <Text style={s.body}>Carregando ofertas…</Text>}{!loading && !count && <Text style={s.body}>Nenhuma oferta registrada. Adicione por link ou preencha manualmente.</Text>}{!!count && <><Text style={[s.body, { fontSize: 13 }]}>{groups.lowest === null ? 'Nenhum preço comum comparável.' : 'Melhor preço salvo: ' + money(groups.lowest) + '.'} Preços do produto, sem somar frete.</Text><Disclosure title={'Ofertas por loja (' + count + ')'}><Text style={[s.body, { fontSize: 12 }]}>Valores salvos. Não verificado na loja.</Text>{!!groups.normal.length && <><Text style={s.label}>Sem condição</Text>{groups.normal.map(row)}</>}{!!groups.conditional.length && <><Text style={s.label}>Preços condicionados — classificação separada</Text>{groups.conditional.map(row)}</>}{!!groups.unavailable.length && <><Text style={s.label}>Indisponíveis — fora da classificação</Text>{groups.unavailable.map(row)}</>}{!!groups.review.length && <><Text style={s.label}>Conferir informações — fora da classificação</Text>{groups.review.map(row)}</>}</Disclosure></>}{!!error && <><Text accessibilityRole="alert" style={s.error}>{error}</Text><TextButton title="Tentar novamente" onPress={() => setReload(v => v + 1)}/></>}
 <KeyboardDialog visible={editing !== undefined} onClose={() => {
            if (!lock.current)
                setEditing(undefined);
        }}>{editing !== undefined && <OfferEditor key={editing?.id ?? 'new'} product={product} offer={editing} disabled={disabled} onBusyChange={value => { lock.current = value; setBusy(value); }} onClose={() => setEditing(undefined)} onSave={async (input, capture) => { await repo.saveOffer(product.id, input, editing?.id, capture); setReload(v => v + 1); }}/>}</KeyboardDialog>
 <KeyboardDialog visible={!!removing} onClose={() => {
            if (!busy)
                setRemoving(null);
        }}><View style={s.card}><Text style={s.heading}>Remover esta oferta?</Text><Text style={s.body}>{removing?.store} · {removing ? money(removing.price_cents) : ''}</Text><Button title="Confirmar remoção" variant="danger" disabled={busy || disabled} onPress={() => { void remove(); }}/><Button title="Cancelar" variant="secondary" disabled={busy} onPress={() => setRemoving(null)}/></View></KeyboardDialog></View>;
}
