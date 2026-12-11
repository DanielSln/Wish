import { useEffect, useState } from 'react';
import { AppState, Text } from 'react-native';
import { useProducts } from '@/data/use-products';
import { useUI } from './ui';
export function AlertReconciler() { const repo = useProducts(), { styles } = useUI(), [error, setError] = useState(''); useEffect(() => { let active = true; const reconcile = () => { void repo.reconcileAlerts().then(() => { if (active)
    setError(''); }).catch(() => { if (active)
    setError('Alertas locais pendentes de avaliação. Abra Alertas para tentar novamente.'); }); }; reconcile(); const listener = AppState.addEventListener('change', s => { if (s === 'active')
    reconcile(); }); return () => { active = false; listener.remove(); }; }, [repo]); return error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null; }
