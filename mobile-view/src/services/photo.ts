import { openInAppCamera } from '../components/InAppCamera';

/**
 * Take a live photo with the in-app camera (never the gallery) and return it as a JPEG data URI,
 * or null when the user cancels. Used for check-out and school entry / exit photos.
 */
export async function takeLivePhoto({ front = false }: { front?: boolean } = {}): Promise<string | null> {
  const photo = await openInAppCamera({ front, quality: 0.4, base64: true, title: front ? 'Selfie' : 'Photo' });
  if (!photo?.base64) return null;
  return `data:image/jpeg;base64,${photo.base64}`;
}

/**
 * Drop-in for ImagePicker.launchCameraAsync that uses the in-app camera, so Android does not close the
 * CRM app while the phone's camera app is open. Same result shape ({ canceled, assets }).
 */
export async function launchInAppCamera(options: { quality?: number; base64?: boolean; cameraType?: unknown; [other: string]: unknown } = {}) {
  const photo = await openInAppCamera({
    quality: options.quality ?? 0.6,
    base64: !!options.base64,
    front: options.cameraType === 'front',
  });
  if (!photo) return { canceled: true as const, assets: null };
  return {
    canceled: false as const,
    assets: [
      {
        uri: photo.uri,
        base64: photo.base64 ?? null,
        width: photo.width,
        height: photo.height,
        fileName: `photo-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
        fileSize: undefined as number | undefined,
      },
    ],
  };
}
