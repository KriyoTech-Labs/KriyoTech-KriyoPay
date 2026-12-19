export const tripRegisterHref = (id: string) =>
  `/fleet/trips?trip=${encodeURIComponent(id)}`;
export const tripTrackingHref = (id: string) =>
  `/fleet/live-tracking?trip=${encodeURIComponent(id)}`;
export const tripBillingHref = (id: string) =>
  `/fleet/ready-to-bill?trip=${encodeURIComponent(id)}`;
