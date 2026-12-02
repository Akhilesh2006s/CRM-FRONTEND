/**
 * Employee location: pin it on the map, or enter / paste the latitude and longitude.
 * Replaces the old "Location upload" PDF. Same options as the web form (components/employees/LocationPicker).
 */
import React, { useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import * as Location from 'expo-location';
import { colors } from '../theme/colors';
import { WebInput, WebLabel } from '../ui/WebPrimitives';
import { googleMapsUrl, locationPickerHtml, parseLatLngText, validLatLng, type LatLng } from '../lib/latLng';

type Props = {
  latitude: string;
  longitude: string;
  onChange: (latitude: string, longitude: string) => void;
  required?: boolean;
};

export default function EmployeeLocationPicker({ latitude, longitude, onChange, required }: Props) {
  const [mode, setMode] = useState<'map' | 'manual'>('map');
  const [paste, setPaste] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const web = useRef<WebView>(null);
  const point = validLatLng(latitude, longitude);
  // Built once per opening so dragging the pin does not reload the map.
  const [mapStart, setMapStart] = useState<LatLng | null>(point);
  const html = useMemo(() => locationPickerHtml(mapStart), [mapStart]);

  const goTo = (p: LatLng) => {
    onChange(String(p.latitude), String(p.longitude));
    web.current?.postMessage(JSON.stringify({ type: 'goto', ...p }));
  };

  const useCurrent = async () => {
    setNote(null);
    setLocating(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') {
        setNote('Location permission is off. Allow it, or pin the location on the map.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const p = validLatLng(pos.coords.latitude, pos.coords.longitude);
      if (p) goTo(p);
    } catch {
      setNote('Could not read the current location. Turn on GPS or pin it on the map.');
    } finally {
      setLocating(false);
    }
  };

  const tab = (key: 'map' | 'manual', label: string) => (
    <TouchableOpacity
      style={[styles.tab, mode === key && styles.tabOn]}
      onPress={() => {
        setMode(key);
        if (key === 'map') setMapStart(validLatLng(latitude, longitude));
      }}
    >
      <Text style={[styles.tabText, mode === key && styles.tabTextOn]}>{label}</Text>
    </TouchableOpacity>
  );

  return (
    <View style={styles.wrap}>
      <WebLabel>{`Location${required ? ' *' : ''}`}</WebLabel>
      <View style={styles.tabs}>
        {tab('map', 'Pin on map')}
        {tab('manual', 'Enter lat & long')}
      </View>

      {mode === 'map' ? (
        <>
          <View style={styles.map}>
            <WebView
              ref={web}
              originWhitelist={['*']}
              source={{ html }}
              nestedScrollEnabled
              onMessage={(e) => {
                try {
                  const d = JSON.parse(e.nativeEvent.data);
                  const p = d?.type === 'pick' ? validLatLng(d.latitude, d.longitude) : null;
                  if (p) onChange(String(p.latitude), String(p.longitude));
                } catch {
                  /* ignore */
                }
              }}
            />
          </View>
          <TouchableOpacity onPress={useCurrent} disabled={locating}>
            <Text style={styles.link}>{locating ? 'Reading location…' : 'Use my current location'}</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <View style={styles.row}>
            <View style={styles.flex}>
              <WebInput
                value={latitude}
                onChangeText={(t) => onChange(t.trim(), longitude)}
                placeholder="Latitude e.g. 17.440081"
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <View style={styles.flex}>
              <WebInput
                value={longitude}
                onChangeText={(t) => onChange(latitude, t.trim())}
                placeholder="Longitude e.g. 78.348915"
                keyboardType="numbers-and-punctuation"
              />
            </View>
          </View>
          <WebInput
            value={paste}
            onChangeText={(text) => {
              setPaste(text);
              const p = parseLatLngText(text);
              setNote(text && !p ? 'Could not find a latitude and longitude in that text.' : null);
              if (p) onChange(String(p.latitude), String(p.longitude));
            }}
            placeholder={'Or paste "17.44, 78.34" or a Google Maps link'}
          />
        </>
      )}

      {point ? (
        <TouchableOpacity onPress={() => Linking.openURL(googleMapsUrl(point))}>
          <Text style={styles.hint}>
            Selected: {point.latitude}, {point.longitude} · <Text style={styles.link}>Open in Google Maps</Text>
          </Text>
        </TouchableOpacity>
      ) : (
        <Text style={styles.hint}>
          {latitude || longitude ? 'Enter a valid latitude (-90 to 90) and longitude (-180 to 180).' : 'No location selected yet.'}
        </Text>
      )}
      {note ? <Text style={styles.error}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  tabs: { flexDirection: 'row', backgroundColor: '#F1F5F9', borderRadius: 10, padding: 4, marginBottom: 8 },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  tabOn: { backgroundColor: '#fff' },
  tabText: { fontSize: 13, color: colors.textSecondary, fontWeight: '600' },
  tabTextOn: { color: '#1D4ED8' },
  map: { height: 260, borderRadius: 10, overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0', marginBottom: 6 },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  link: { color: '#1D4ED8', fontWeight: '600', fontSize: 13, marginVertical: 4 },
  hint: { fontSize: 12, color: colors.textTertiary, marginTop: 4 },
  error: { fontSize: 12, color: '#DC2626', marginTop: 4 },
});
