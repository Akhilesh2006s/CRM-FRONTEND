/**
 * Trainer feedback PDFs (V1.2 §8.4) are private: fetched through an authenticated API that checks
 * who may see them, then saved to the device and opened with the share / open sheet.
 */
import { Alert, Platform } from 'react-native';
import { documentDirectory, writeAsStringAsync } from 'expo-file-system/legacy';
import { apiService } from '../services/api';

export type FeedbackKind = 'visit' | 'training' | 'service';
export type FeedbackRef = { kind: FeedbackKind; id: string };

/** Product Managers use their own API path. */
export async function openFeedbackFile(ref: FeedbackRef, opts: { productManager?: boolean } = {}) {
  try {
    const base = opts.productManager ? '/product-manager/feedback' : '/training-feedback';
    const data = (await apiService.get(`${base}/${ref.kind}/${ref.id}/file`, { timeout: 60000 })) as { dataUrl?: string; name?: string };
    const dataUrl = String(data?.dataUrl || '');
    const comma = dataUrl.indexOf(',');
    if (comma < 0) throw new Error('No feedback form is on file.');
    const name = (data?.name || 'feedback.pdf').replace(/[^\w.-]+/g, '_');
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const w = window.open();
      if (w) w.document.write(`<iframe src="${dataUrl}" style="border:0;width:100%;height:100%"></iframe>`);
      return;
    }
    if (!documentDirectory) throw new Error('File storage is not available on this device');
    const uri = `${documentDirectory}${Date.now()}-${name.endsWith('.pdf') ? name : `${name}.pdf`}`;
    await writeAsStringAsync(uri, dataUrl.slice(comma + 1), { encoding: 'base64' });
    const Sharing = require('expo-sharing');
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Feedback form' });
    } else {
      Alert.alert('Saved', `Feedback form saved to:\n${uri}`);
    }
  } catch (e: any) {
    Alert.alert('Feedback form', e?.message || 'Could not open the feedback form.');
  }
}
