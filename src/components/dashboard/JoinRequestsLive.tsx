/**
 * Join requests, kept live.
 *
 * Wraps PracticeCodeRow for the main (practice-code) queue: it renders the
 * server-fetched list first, then swaps to whatever
 * /api/join-requests/live has pushed since, as soon as it has pushed
 * anything - so a request that arrives while a physio is on this page shows
 * up without a reload. See LiveJoinRequestsContext for where the list comes
 * from.
 */

'use client';

import type { ComponentProps } from 'react';
import PracticeCodeRow from '@/components/dashboard/PracticeCodeRow';
import { useLiveJoinRequests } from '@/lib/patients/LiveJoinRequestsContext';

type RowProps = ComponentProps<typeof PracticeCodeRow>;

export default function JoinRequestsLive({
  initialRequests,
  initialRequestsFailed,
  ...rest
}: Omit<RowProps, 'requests' | 'requestsFailed'> & {
  initialRequests: RowProps['requests'];
  initialRequestsFailed: boolean;
}) {
  const live = useLiveJoinRequests();

  return (
    <PracticeCodeRow
      {...rest}
      requests={live ?? initialRequests}
      // Once the live stream has answered at all, it is the source of
      // truth - the server's failure (if any) is moot.
      requestsFailed={live ? false : initialRequestsFailed}
    />
  );
}
