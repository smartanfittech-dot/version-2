/**
 * Notification Listener
 *
 * Listens to Firestore for new notifications in real-time.
 * Automatically adds new notifications to the notification context.
 */

'use client';

import React, { useEffect } from 'react';
import { collection, query, where, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { ensureFirebaseAuth } from '@/lib/auth/firebaseClientAuth';
import { useNotifications } from './NotificationProvider';
import type { Notification } from '@/types/notifications';

interface NotificationListenerProps {
  userId: string;
}

export function NotificationListener({ userId }: NotificationListenerProps) {
  const { addNotification, dismissNotification, hydrateNotifications } = useNotifications();

  useEffect(() => {
    if (!userId) return;

    // Query for notifications for this user
    const notificationsRef = collection(db, `users/${userId}/notifications`);
    const q = query(
      notificationsRef,
      where('dismissed', '==', false),
      orderBy('created_at', 'desc'),
      limit(50) // Limit to 50 most recent notifications
    );

    // Listen for real-time updates - once the browser's Firebase SDK is signed
    // in as this user, which the security rules require.
    let unsubscribe = () => {};
    let cancelled = false;
    // The query's first result is everything already undismissed on the
    // account - including a join request that arrived while this tab was
    // closed. That batch is hydrated in one go, below; only changes AFTER it
    // are genuinely new and go through `addNotification`'s sound/toast/push.
    let seenInitialSnapshot = false;

    ensureFirebaseAuth(userId).then(
      () => {
        if (cancelled) return;
        unsubscribe = onSnapshot(
          q,
          (snapshot) => {
            if (!seenInitialSnapshot) {
              seenInitialSnapshot = true;
              hydrateNotifications(
                snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as Notification)
              );
              return;
            }

            snapshot.docChanges().forEach((change) => {
              if (change.type === 'added') {
                addNotification({ id: change.doc.id, ...change.doc.data() } as Notification);
              } else if (change.type === 'removed') {
                // No longer matches `dismissed == false` - e.g. a join request
                // just accepted or declined. Take it out of the bell too,
                // rather than leaving a stale entry nobody can act on again.
                dismissNotification(change.doc.id);
              }
            });
          },
          (error) => {
            // Notifications need Firestore indexes that may not be set up yet;
            // non-critical, so don't flood the console over it.
            if (error.code !== 'permission-denied' && error.code !== 'failed-precondition') {
              console.error('Error listening to notifications:', error);
            }
          }
        );
      },
      (error) => {
        console.error('Could not start live notifications:', error);
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [userId, addNotification, dismissNotification, hydrateNotifications]);

  return null; // This is a headless component
}
