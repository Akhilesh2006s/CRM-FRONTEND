import { Alert, Linking, PermissionsAndroid, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';

/**
 * Asked once after login (and again on each app start while something is still off): camera for the
 * selfie and school photos, location for attendance and the day route, notifications (Android 13+)
 * for the day-tracking notice. Already-allowed permissions are skipped without a prompt.
 */
export async function askAppPermissions(): Promise<void> {
  const blocked: string[] = [];
  try {
    const cam = await ImagePicker.getCameraPermissionsAsync();
    if (cam.status !== 'granted') {
      const asked = cam.canAskAgain ? await ImagePicker.requestCameraPermissionsAsync() : cam;
      if (asked.status !== 'granted') blocked.push('Camera');
    }
  } catch { /* ignore */ }
  try {
    const loc = await Location.getForegroundPermissionsAsync();
    if (loc.status !== 'granted') {
      const asked = loc.canAskAgain ? await Location.requestForegroundPermissionsAsync() : loc;
      if (asked.status !== 'granted') blocked.push('Location');
    }
  } catch { /* ignore */ }
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const perm = 'android.permission.POST_NOTIFICATIONS' as any;
      if (!(await PermissionsAndroid.check(perm))) await PermissionsAndroid.request(perm);
    }
  } catch { /* ignore */ }
  if (blocked.length) {
    Alert.alert(
      'Allow permissions',
      `${blocked.join(' and ')} access is off. Attendance, check-in and photos need it. Open Settings → Permissions and allow ${blocked.join(' and ')}.`,
      [
        { text: 'Later', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() },
      ],
    );
  }
}
