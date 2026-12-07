/**
 * Driver App Root - Redirects to trips
 */

'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function DriverRootPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/driver/trips');
  }, [router]);

  return null;
}
