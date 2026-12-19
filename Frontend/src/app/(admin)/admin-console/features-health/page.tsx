import type { Metadata } from "next";
import { AdminFeaturesHealth } from "@/components/admin/features-health";

export const metadata: Metadata = { title: "Features Health | KriyoConnect" };

export default function FeaturesHealthPage() {
  return <AdminFeaturesHealth />;
}
