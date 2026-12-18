/**
 * A patient's own profile photo, as the mobile app's face-capture flow
 * stores it: Storage, at `user_faces/{uid}/face.jpg`, with a download token
 * already set on the object's metadata - not a Firestore field, and not
 * something this dashboard ever writes.
 *
 * A patient without one (never captured, or the object missing) is not an
 * error - every caller falls back to initials, so this never throws.
 */

import 'server-only';

import { adminBucket } from '@/lib/firebase/admin';

function urlFor(bucketName: string, objectName: string, token: string): string {
  return (
    `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/` +
    `${encodeURIComponent(objectName)}?alt=media&token=${token}`
  );
}

/** One patient's photo URL, or '' if they have none. */
export async function patientPhotoUrl(uid: string): Promise<string> {
  if (!uid) return '';

  try {
    const bucket = adminBucket();
    const objectName = `user_faces/${uid}/face.jpg`;
    const file = bucket.file(objectName);
    const [meta] = await file.getMetadata();
    const tokens = meta.metadata?.firebaseStorageDownloadTokens;
    const token = typeof tokens === 'string' ? tokens.split(',')[0] : '';
    return token ? urlFor(bucket.name, objectName, token) : '';
  } catch {
    // Most commonly: no such object - this patient has no photo. Treated the
    // same as any other failure, since either way there is nothing to show.
    return '';
  }
}

/** Several patients' photo URLs at once, keyed by uid - absent entries have none. */
export async function patientPhotoUrls(uids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(uids.filter(Boolean))];
  const urls = await Promise.all(unique.map((uid) => patientPhotoUrl(uid)));
  const map = new Map<string, string>();
  unique.forEach((uid, i) => {
    if (urls[i]) map.set(uid, urls[i]);
  });
  return map;
}
