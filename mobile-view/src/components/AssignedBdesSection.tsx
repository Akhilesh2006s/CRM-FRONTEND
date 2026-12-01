import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Text, TouchableOpacity, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PageSection } from '../ui/ScreenShell';
import { WebInput, WebButton } from '../ui/WebPrimitives';
import { apiService } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { colors } from '../theme/colors';

type Bde = { _id: string; name: string; empCode?: string; zone?: string };

/**
 * V1.2 §8.1 Assigned BDEs (same as web): the trainer sees the client schools of these BDEs.
 * Admin / Super Admin assign them; others see the list read-only.
 */
export default function AssignedBdesSection({ trainerId }: { trainerId: string }) {
  const { user } = useAuth();
  const role = String((user as any)?.role || '');
  const canEdit = role === 'Admin' || role === 'Super Admin' || (user as any)?.isSuperAdmin === true;
  const [options, setOptions] = useState<Bde[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [assigned, setAssigned] = useState<Bde[]>([]);
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!trainerId) return;
    Promise.all([
      apiService.get(`/trainers/${trainerId}/bdes`),
      canEdit ? apiService.get('/trainers/bde-options').catch(() => []) : Promise.resolve([]),
    ])
      .then(([mine, all]: any[]) => {
        const bdes: Bde[] = mine?.bdes || [];
        setAssigned(bdes);
        setSelected(bdes.map((b) => b._id));
        setOptions(Array.isArray(all) ? all : []);
      })
      .catch((e: any) => Alert.alert('Error', e?.message || 'Failed to load assigned BDEs'))
      .finally(() => setLoading(false));
  }, [trainerId, canEdit]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = t ? options.filter((b) => [b.name, b.empCode, b.zone].some((v) => String(v || '').toLowerCase().includes(t))) : options;
    return [...list].sort((a, b) => Number(selected.includes(b._id)) - Number(selected.includes(a._id)));
  }, [options, q, selected]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await apiService.put(`/trainers/${trainerId}/bdes`, { bdeIds: selected });
      setAssigned(res?.bdes || []);
      Alert.alert('Saved', 'Assigned BDEs saved');
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not save assigned BDEs');
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageSection title="Assigned BDEs" description="The trainer sees the client schools of these BDEs.">
      {loading ? (
        <Text style={styles.meta}>Loading…</Text>
      ) : !canEdit ? (
        <Text style={styles.meta}>{assigned.map((b) => b.name).join(', ') || 'No BDEs assigned.'}</Text>
      ) : (
        <View>
          <WebInput placeholder="Search BDE by name, code or zone" value={q} onChangeText={setQ} />
          {shown.slice(0, 80).map((b) => {
            const on = selected.includes(b._id);
            return (
              <TouchableOpacity
                key={b._id}
                style={styles.row}
                onPress={() => setSelected((cur) => (on ? cur.filter((id) => id !== b._id) : [...cur, b._id]))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.primary : colors.textMuted} />
                <Text style={styles.name}>{b.name}</Text>
                <Text style={styles.meta}>{[b.empCode, b.zone].filter(Boolean).join(' · ')}</Text>
              </TouchableOpacity>
            );
          })}
          {shown.length === 0 ? <Text style={styles.meta}>No BDEs found.</Text> : null}
          <Text style={[styles.meta, { marginVertical: 8 }]}>{selected.length} selected</Text>
          <WebButton title={saving ? 'Saving…' : 'Save Assigned BDEs'} onPress={save} loading={saving} />
        </View>
      )}
    </PageSection>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#EEF2F7' },
  name: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  meta: { fontSize: 13, color: colors.textTertiary },
});
