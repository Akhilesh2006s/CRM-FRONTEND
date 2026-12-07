/**
 * In-app camera. Photos are taken inside the CRM app instead of opening the phone's own camera app:
 * on many Android phones the system closes the CRM app while the other camera app is open (low memory),
 * so the app restarted or "came back" without the photo. Render <InAppCameraHost /> once at the app root
 * and call openInAppCamera() from anywhere.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Linking } from 'react-native';
import { CameraView } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import { SafeAreaView } from 'react-native-safe-area-context';

export type CameraPhoto = { uri: string; base64?: string; width: number; height: number };
type Request = { front: boolean; quality: number; base64: boolean; title?: string };

let show: ((req: Request) => Promise<CameraPhoto | null>) | null = null;

/** Opens the in-app camera; resolves with the photo, or null when closed without one. */
export async function openInAppCamera({
  front = false,
  quality = 0.5,
  base64 = false,
  title,
}: { front?: boolean; quality?: number; base64?: boolean; title?: string } = {}): Promise<CameraPhoto | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (perm.status !== 'granted') {
    throw new Error('Camera permission is needed. Allow camera access for this app in your phone settings.');
  }
  if (!show) throw new Error('Camera is not ready yet. Try again.');
  return show({ front, quality, base64, title });
}

export function InAppCameraHost() {
  const [req, setReq] = useState<Request | null>(null);
  const [facing, setFacing] = useState<'front' | 'back'>('back');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const resolver = useRef<((p: CameraPhoto | null) => void) | null>(null);
  const cam = useRef<CameraView>(null);

  useEffect(() => {
    show = (r) =>
      new Promise((resolve) => {
        resolver.current?.(null); // a second open replaces the first
        resolver.current = resolve;
        setFacing(r.front ? 'front' : 'back');
        setReady(false);
        setBusy(false);
        setError(null);
        setReq(r);
      });
    return () => {
      show = null;
    };
  }, []);

  const finish = (photo: CameraPhoto | null) => {
    const done = resolver.current;
    resolver.current = null;
    setReq(null);
    done?.(photo);
  };

  const capture = async () => {
    if (!cam.current || !req || busy) return;
    setBusy(true);
    setError(null);
    try {
      const shot = await cam.current.takePictureAsync({ quality: req.quality, base64: req.base64 });
      if (!shot?.uri) throw new Error('No photo');
      finish({ uri: shot.uri, base64: shot.base64, width: shot.width, height: shot.height });
    } catch {
      setError('Could not take the photo. Hold the phone steady and try again.');
      setBusy(false);
    }
  };

  return (
    <Modal visible={!!req} animationType="slide" onRequestClose={() => finish(null)} statusBarTranslucent>
      <SafeAreaView style={styles.wrap} edges={['top', 'bottom']}>
        <View style={styles.top}>
          <TouchableOpacity onPress={() => finish(null)} style={styles.topBtn}>
            <Text style={styles.topText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.title} numberOfLines={1}>{req?.title || 'Take photo'}</Text>
          <TouchableOpacity onPress={() => setFacing((f) => (f === 'front' ? 'back' : 'front'))} style={styles.topBtn}>
            <Text style={styles.topText}>Flip</Text>
          </TouchableOpacity>
        </View>
        <View style={styles.preview}>
          {req ? (
            <CameraView
              ref={cam}
              style={StyleSheet.absoluteFill}
              facing={facing}
              onCameraReady={() => setReady(true)}
              onMountError={() => setError('The camera could not start. Close other camera apps, then try again.')}
            />
          ) : null}
          {!ready && !error ? <ActivityIndicator color="#fff" size="large" /> : null}
        </View>
        {error ? (
          <TouchableOpacity onPress={() => Linking.openSettings()}>
            <Text style={styles.error}>{error}</Text>
          </TouchableOpacity>
        ) : null}
        <View style={styles.bottom}>
          <TouchableOpacity style={[styles.shutter, (!ready || busy) && styles.dim]} onPress={capture} disabled={!ready || busy}>
            {busy ? <ActivityIndicator color="#111" /> : <View style={styles.shutterInner} />}
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: '#000' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, paddingVertical: 10 },
  topBtn: { paddingVertical: 6, paddingHorizontal: 8, minWidth: 64 },
  topText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  title: { color: '#fff', fontSize: 16, fontWeight: '700', flex: 1, textAlign: 'center' },
  preview: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  error: { color: '#FCA5A5', textAlign: 'center', padding: 12, fontSize: 14 },
  bottom: { alignItems: 'center', paddingVertical: 20 },
  shutter: { width: 76, height: 76, borderRadius: 38, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  shutterInner: { width: 62, height: 62, borderRadius: 31, borderWidth: 3, borderColor: '#111' },
  dim: { opacity: 0.5 },
});
