'use server';

/**
 * Saving the profile shown on the settings page.
 *
 * A doctor's details live in /doctors/{uid}; a physiotherapist's in their
 * /physios record. Which one is written is decided from the verified session,
 * never from the form, so this cannot be pointed at someone else's record.
 *
 * Email is deliberately not editable here: it is the Firebase Auth identity
 * used to sign in, and changing it in Firestore alone would leave the two
 * disagreeing about who the account belongs to.
 */

import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { adminDb, adminBucket } from '@/lib/firebase/admin';
import { getCurrentUser } from '@/lib/auth/session';

export interface SaveState {
  ok: boolean;
  message: string;
}

function revalidateSettings() {
  revalidatePath('/dashboard/admin/settings');
  revalidatePath('/dashboard/physio/settings');
  // The sidebar brand reads the same fields, on every page of the dashboard.
  revalidatePath('/dashboard', 'layout');
}

export async function saveProfileAction(formData: FormData): Promise<SaveState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: 'Your session has expired. Please sign in again.' };

  const name = String(formData.get('name') ?? '').trim();
  const reference = String(formData.get('reference') ?? '').trim();
  const place = String(formData.get('place') ?? '').trim();
  // Only the physio form has these fields; a doctor's FormData simply lacks
  // them. Stored upper-case so the sidebar brand always reads as one, no
  // matter how it was typed - see the hint under this field in Settings.
  const organizationName = String(formData.get('organizationName') ?? '').trim().toUpperCase();
  const specialization = String(formData.get('specialization') ?? '').trim();

  if (!name) return { ok: false, message: 'Enter your name.' };

  try {
    if (user.role === 'doctor') {
      // Field names follow the registry's own convention for this collection.
      await adminDb
        .collection('doctors')
        .doc(user.uid)
        .set({ doctor_name: name, docID: reference, hospitalID: place }, { merge: true });
    } else {
      // Keyed by uid, and using the collection's own field names.
      const ref = adminDb.collection('physios').doc(user.uid);
      if (!(await ref.get()).exists) {
        return { ok: false, message: 'You have no physiotherapist record to update.' };
      }

      await ref.set(
        {
          physio_name: name,
          licenceNumber: reference,
          clinicId: place,
          // The sidebar's brand name - see src/lib/auth/session.ts, where
          // this same field is read back as `workspaceName`.
          physio_clinic: organizationName,
          // Shown under the brand name in the sidebar - same field the
          // admin's invite form already writes (src/lib/physios/invite.ts).
          physio_specialization: specialization,
        },
        { merge: true }
      );
    }

    revalidateSettings();
    return { ok: true, message: 'Profile saved.' };
  } catch (error) {
    console.error('[settings] could not save profile', error);
    return { ok: false, message: 'Could not save your profile. Please try again.' };
  }
}

export interface LogoUploadState extends SaveState {
  /** The uploaded logo's public URL, once saved onto the physio's record. */
  url?: string;
}

const LOGO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'image/bmp': 'bmp',
  'image/tiff': 'tiff',
  'image/avif': 'avif',
};
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

/**
 * Upload the practice's logo and save it onto the physio's own record in one
 * step - an avatar-style control, not something that waits for the rest of
 * the settings form to be submitted. The browser already center-crops the
 * image to a square before it gets here (see cropToSquare in account.tsx);
 * this only validates and stores whatever bytes it is handed.
 */
export async function uploadOrganizationLogoAction(formData: FormData): Promise<LogoUploadState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: 'Your session has expired. Please sign in again.' };
  if (user.role !== 'physio') return { ok: false, message: 'Only a physiotherapist has a practice logo.' };

  const file = formData.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Choose an image to upload.' };
  const ext = LOGO_TYPES[file.type];
  if (!ext) return { ok: false, message: 'Upload a JPG, PNG, WebP, GIF, SVG, BMP, TIFF or AVIF image.' };
  if (file.size > MAX_LOGO_BYTES) return { ok: false, message: 'The logo must be 5 MB or smaller.' };

  try {
    const ref = adminDb.collection('physios').doc(user.uid);
    if (!(await ref.get()).exists) {
      return { ok: false, message: 'You have no physiotherapist record to update.' };
    }

    const bucket = adminBucket();
    // One fixed path per physio - a re-upload overwrites it, rather than
    // piling up a new object under Storage every time the logo changes.
    const objectName = `physios/${user.uid}/profile.${ext}`;
    const token = randomUUID();
    await bucket.file(objectName).save(Buffer.from(await file.arrayBuffer()), {
      contentType: file.type,
      resumable: false,
      metadata: { metadata: { firebaseStorageDownloadTokens: token } },
    });
    const url =
      `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/` +
      `${encodeURIComponent(objectName)}?alt=media&token=${token}`;

    await ref.set({ logo_url: url }, { merge: true });
    revalidateSettings();
    return { ok: true, message: 'Logo updated.', url };
  } catch (error) {
    console.error('[settings] logo upload failed', error);
    return { ok: false, message: 'Could not upload that logo. Please try again.' };
  }
}

/** Clear the practice's logo, falling the sidebar back to initials. */
export async function removeOrganizationLogoAction(): Promise<SaveState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: 'Your session has expired. Please sign in again.' };
  if (user.role !== 'physio') return { ok: false, message: 'Only a physiotherapist has a practice logo.' };

  try {
    await adminDb.collection('physios').doc(user.uid).set({ logo_url: '' }, { merge: true });
    revalidateSettings();
    return { ok: true, message: 'Logo removed.' };
  } catch (error) {
    console.error('[settings] could not remove logo', error);
    return { ok: false, message: 'Could not remove the logo. Please try again.' };
  }
}
