import type { Metadata } from "next";
import { AdminSystemHealth } from "@/components/admin/system-health";

export const metadata: Metadata = { title: "System Health | KriyoConnect" };

export default function SystemHealthPage() {
  return <AdminSystemHealth />;
}
