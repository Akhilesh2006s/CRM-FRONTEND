import React, { useCallback, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { colors } from '../../theme/colors';
import ScreenShell from '../../ui/ScreenShell';
import { WebInput } from '../../ui/WebPrimitives';
import { Card, CardTitle, InfoRow, EmptyState, type Tone } from '../../ui/Kit';
import { apiService } from '../../services/api';
import { showAlert } from '../../utils/showAlert';
import SchoolOverview from '../../components/SchoolOverview';
import { useAuth } from '../../context/AuthContext';
import SchoolLocation, { primeSchoolLocations, type SchoolPoint } from '../../components/SchoolLocation';
import { ymdToDmy } from '../../utils/dateFormat';

/** Same tags as the server (backend utils/schoolStatus.js). */
const TAGS = ['Lead', 'PO Dropped', 'DC Dropped', 'Client for Renewal', 'Renewed'] as const;
type Tag = (typeof TAGS)[number];

const TAG_TONE: Record<Tag, Tone> = {
  Lead: 'info',
  'PO Dropped': 'warning',
  'DC Dropped': 'success',
  'Client for Renewal': 'error',
  Renewed: 'success',
};

type School = {
  _id: string;
  school_name?: string;
  school_code?: string;
  contact_person?: string;
  contact_mobile?: string;
  zone?: string;
  area?: string;
  city?: string;
  location?: string;
  follow_up_date?: string;
  year?: string;
  statusTag: Tag;
  schoolLocation?: SchoolPoint | null;
  assignedId?: string;
  assignedName?: string;
  assignedRole?: string;
  zonalManagerId?: string;
  zonalManagerName?: string;
  assigned_to?: { _id?: string; name?: string } | string | null;
};

type Person = {
  _id: string;
  name?: string;
  role?: string;
  zone?: string;
  zones?: string[];
  executiveManagerId?: { _id?: string; name?: string } | string | null;
};

type ZoneRow = {
  name?: string;
  managerId?: { _id?: string; name?: string } | string | null;
};

const zoneKey = (name?: string) => String(name || '').trim().toLowerCase();
const managerIdOf = (value?: Person['executiveManagerId'] | ZoneRow['managerId']) => {
  if (!value) return '';
  if (typeof value === 'object') return String(value._id || '');
  return String(value);
};

async function withAssignments(rows: School[]): Promise<School[]> {
  const withIds = rows.map((school) => {
    const assigned = school.assigned_to;
    const assignedId = school.assignedId || (assigned && typeof assigned === 'object' ? String(assigned._id || '') : typeof assigned === 'string' ? assigned : '');
    const assignedName = school.assignedName || (assigned && typeof assigned === 'object' ? assigned.name || '' : '');
    return { ...school, assignedId, assignedName };
  });
  if (withIds.every((school) => school.zonalManagerName)) return withIds;
  const [employees, zones, managers] = await Promise.all([
    apiService.get('/employees').catch(() => []),
    apiService.get('/zones').catch(() => []),
    apiService.get('/executive-managers').catch(() => []),
  ]);
  const people = new Map<string, Person>((Array.isArray(employees) ? employees : []).map((person: Person) => [String(person._id), person]));
  const managerById = new Map<string, Person>((Array.isArray(managers) ? managers : []).map((manager: Person) => [String(manager._id), manager]));
  for (const person of people.values()) {
    if (person.role === 'Executive Manager' && !managerById.has(String(person._id))) managerById.set(String(person._id), person);
  }
  const byZone = new Map<string, { id: string; name: string }>();
  for (const zone of Array.isArray(zones) ? zones as ZoneRow[] : []) {
    const id = managerIdOf(zone.managerId);
    const manager = managerById.get(id);
    const name = manager?.name || (zone.managerId && typeof zone.managerId === 'object' ? zone.managerId.name || '' : '');
    if (zoneKey(zone.name) && id && name) byZone.set(zoneKey(zone.name), { id, name });
  }
  for (const manager of managerById.values()) {
    for (const name of [manager.zone, ...(manager.zones || [])]) {
      const key = zoneKey(name);
      if (key && !byZone.has(key)) byZone.set(key, { id: String(manager._id), name: manager.name || '' });
    }
  }
  return withIds.map((school) => {
    if (school.zonalManagerName) return school;
    const person = school.assignedId ? people.get(school.assignedId) : undefined;
    let zonalManagerId = school.zonalManagerId || '';
    let zonalManagerName = '';
    if (person?.role === 'Executive Manager') {
      zonalManagerId = String(person._id);
      zonalManagerName = person.name || school.assignedName || '';
    } else if (person?.executiveManagerId) {
      zonalManagerId = managerIdOf(person.executiveManagerId);
      zonalManagerName =
        (typeof person.executiveManagerId === 'object' ? person.executiveManagerId.name || '' : '') ||
        managerById.get(zonalManagerId)?.name ||
        people.get(zonalManagerId)?.name ||
        '';
    }
    if (!zonalManagerName) {
      for (const name of [person?.zone, ...(person?.zones || []), school.zone]) {
        const hit = byZone.get(zoneKey(name));
        if (hit?.name) {
          zonalManagerId = hit.id;
          zonalManagerName = hit.name;
          break;
        }
      }
    }
    return { ...school, assignedName: school.assignedName || person?.name || '', zonalManagerId, zonalManagerName };
  });
}

const day = (v?: string) => (v ? ymdToDmy(String(v).slice(0, 10)) : '');

/**
 * My Schools: every school assigned to the BDE in one list — leads and clients — each tagged
 * Lead, PO Dropped, DC Dropped, Client for Renewal or Renewed (from its deals, DCs and academic year).
 */
export default function MySchoolsScreen() {
  const { user } = useAuth();
  const role = String(user?.role || '');
  const seesManagers = role === 'Admin' || role === 'Super Admin' || user?.isSuperAdmin === true;
  const seesTeam = seesManagers || role === 'Executive Manager';
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<'All' | Tag>('All');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [managerId, setManagerId] = useState('');
  const [assignedId, setAssignedId] = useState('');

  const load = useCallback(async () => {
    try {
      const data = await apiService.get('/dc-orders/my-schools', { timeout: 45000 });
      const rows: School[] = Array.isArray(data) ? data : [];
      const points: Record<string, SchoolPoint | null> = {};
      rows.forEach((r) => {
        if (r.school_code) points[r.school_code] = r.schoolLocation || null;
      });
      primeSchoolLocations(points);
      setSchools(seesTeam ? await withAssignments(rows) : rows);
    } catch (e: any) {
      showAlert('Error', e?.message || 'Failed to load schools');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [seesTeam]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const managers = [...new Map(schools.filter((s) => s.zonalManagerId).map((s) => [s.zonalManagerId as string, s.zonalManagerName || 'Zonal Manager'])).entries()];
  const assignees = [...new Map(
    schools
      .filter((s) => s.assignedId && (!managerId || s.zonalManagerId === managerId))
      .map((s) => [s.assignedId as string, s.assignedName || 'Assigned']),
  ).entries()];
  const scoped = schools.filter((s) => (!managerId || s.zonalManagerId === managerId) && (!assignedId || s.assignedId === assignedId));
  const visible = scoped.filter((s) => {
    if (filter !== 'All' && s.statusTag !== filter) return false;
    if (!words.length) return true;
    const hay = [s.school_name, s.school_code, s.contact_person, s.contact_mobile, s.zone, s.area, s.city, s.location, s.statusTag, s.assignedName, s.zonalManagerName]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const count = (t: 'All' | Tag) => (t === 'All' ? scoped.length : scoped.filter((s) => s.statusTag === t).length);

  return (
    <ScreenShell
      title="My Schools"
      subtitle={
        seesManagers
          ? 'Schools assigned to Zonal Managers and BDEs. Tap a school for its details.'
          : seesTeam
            ? 'Schools assigned to you and to the BDEs you supervise. Tap a school for its details.'
            : 'All your schools: leads and clients. Tap a school for its details.'
      }
      loading={loading && !refreshing}
      refreshing={refreshing}
      onRefresh={() => {
        setRefreshing(true);
        load();
      }}
    >
      <WebInput placeholder="Search school, code, contact, area…" value={search} onChangeText={setSearch} />
      {seesManagers ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ marginBottom: 12 }}>
          <TouchableOpacity style={[styles.chip, !managerId && styles.chipOn]} onPress={() => { setManagerId(''); setAssignedId(''); }}>
            <Text style={[styles.chipText, !managerId && styles.chipTextOn]}>All Zonal Managers</Text>
          </TouchableOpacity>
          {managers.map(([id, name]) => (
            <TouchableOpacity key={id} style={[styles.chip, managerId === id && styles.chipOn]} onPress={() => { setManagerId(id); setAssignedId(''); }}>
              <Text style={[styles.chipText, managerId === id && styles.chipTextOn]}>{name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      {seesTeam ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ marginBottom: 12 }}>
          <TouchableOpacity style={[styles.chip, !assignedId && styles.chipOn]} onPress={() => setAssignedId('')}>
            <Text style={[styles.chipText, !assignedId && styles.chipTextOn]}>All BDEs</Text>
          </TouchableOpacity>
          {assignees.map(([id, name]) => (
            <TouchableOpacity key={id} style={[styles.chip, assignedId === id && styles.chipOn]} onPress={() => setAssignedId(id)}>
              <Text style={[styles.chipText, assignedId === id && styles.chipTextOn]}>{name}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={{ marginBottom: 12 }}>
        {(['All', ...TAGS] as const).map((t) => (
          <TouchableOpacity key={t} style={[styles.chip, filter === t && styles.chipOn]} onPress={() => setFilter(t)}>
            <Text style={[styles.chipText, filter === t && styles.chipTextOn]}>
              {t} ({count(t)})
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {visible.length === 0 ? (
        <EmptyState icon="🏫" title="No schools found" />
      ) : (
        visible.map((s) => {
          const open = openId === s._id;
          return (
            <Card key={s._id} onPress={() => setOpenId(open ? null : s._id)}>
              <CardTitle
                title={s.school_name || 'Unnamed School'}
                subtitle={[s.school_code, s.year].filter(Boolean).join(' · ') || undefined}
                badge={s.statusTag}
                tone={TAG_TONE[s.statusTag] || 'neutral'}
              />
              {seesTeam ? <InfoRow label="Zonal Manager" value={s.zonalManagerName || undefined} /> : null}
              {seesTeam ? <InfoRow label="Assigned to" value={s.assignedName || undefined} /> : null}
              <InfoRow label="Contact" value={s.contact_person || undefined} />
              <InfoRow label="Mobile" value={s.contact_mobile || undefined} phone />
              <InfoRow label="Area" value={[s.area, s.city].filter(Boolean).join(', ') || undefined} />
              {s.statusTag === 'Lead' ? <InfoRow label="Follow-up" value={day(s.follow_up_date) || undefined} /> : null}
              <SchoolLocation schoolCode={s.school_code} schoolName={s.school_name} />
              <View style={styles.footer}>
                <Text style={styles.footerToggle}>{open ? 'Hide details ⌃' : 'Details ⌄'}</Text>
              </View>
              {open ? <SchoolOverview leadId={s._id} /> : null}
            </Card>
          );
        })
      )}
    </ScreenShell>
  );
}

const styles = StyleSheet.create({
  chips: { gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.backgroundLight,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipOn: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  chipTextOn: { color: colors.textLight },
  footer: { alignItems: 'flex-end', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#EEF2F7' },
  footerToggle: { fontSize: 13, fontWeight: '600', color: colors.primaryDark },
});
