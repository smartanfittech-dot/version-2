/**
 * Privacy Policy - public, unauthenticated page (see PUBLIC_ROUTES in
 * src/proxy.ts). Linked from the sign-in footer. The actual content is a
 * client component (PrivacyPolicyContent) because it uses styled-jsx, which
 * `metadata` here cannot live alongside.
 */

import type { Metadata } from 'next';
import PrivacyPolicyContent from './PrivacyPolicyContent';

export const metadata: Metadata = {
  title: 'Privacy Policy - Smartan Rehab',
};

export default function PrivacyPolicyPage() {
  return <PrivacyPolicyContent />;
}
