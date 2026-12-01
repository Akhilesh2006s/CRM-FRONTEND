import React, { useState } from 'react';
import { Modal, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import { WebButton } from '../ui/WebPrimitives';

export type TemporaryPasswordInfo = { name: string; password: string };

/**
 * Shows a server-generated temporary password once (no default passwords, V1.2). Same wording as the
 * web (components/auth/TemporaryPasswordDialog.tsx). "Copy" uses the clipboard on web and the phone's
 * share sheet (which has Copy) on Android / iOS.
 */
export default function TemporaryPasswordModal({ info, onClose }: { info: TemporaryPasswordInfo | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (!info) return;
    try {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (Platform.OS === 'web' && nav?.clipboard?.writeText) {
        await nav.clipboard.writeText(info.password);
        setCopied(true);
        return;
      }
      await Share.share({ message: info.password });
      setCopied(true);
    } catch {
      /* the password stays visible and selectable */
    }
  };
  const close = () => {
    setCopied(false);
    onClose();
  };
  return (
    <Modal visible={!!info} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Temporary password</Text>
          <Text style={styles.text}>
            For {info?.name || 'this user'}. It is shown only once: copy it now and share it with them. They should change it after
            logging in.
          </Text>
          <Text selectable style={styles.password}>
            {info?.password}
          </Text>
          <View style={styles.row}>
            <WebButton title={copied ? 'Copied' : 'Copy'} variant="outline" onPress={() => void copy()} />
            <WebButton title="Done" onPress={close} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'center', padding: 20 },
  card: { backgroundColor: colors.backgroundLight, borderRadius: 14, padding: 18 },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary, marginBottom: 6 },
  text: { fontSize: 14, color: colors.textSecondary, marginBottom: 12 },
  password: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: colors.textPrimary,
    backgroundColor: colors.backgroundMuted,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    textAlign: 'center',
    marginBottom: 14,
  },
  row: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
});
