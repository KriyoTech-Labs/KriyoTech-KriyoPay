/**
 * Driver App Layout
 * Mobile-first layout for driver PWA
 */

import { ReactNode } from 'react';
import { DriverProvider } from '@/components/driver/DriverProvider';
import { OfflineBanner } from '@/components/driver/OfflineBanner';
import { DriverBottomNav } from '@/components/driver/DriverBottomNav';
import '@/app/(driver)/driver.css';

export default function DriverLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <DriverProvider>
      <div className="driver-layout">
        <OfflineBanner />
        <main className="driver-main">
          {children}
        </main>
        <DriverBottomNav />
      </div>
    </DriverProvider>
  );
}
