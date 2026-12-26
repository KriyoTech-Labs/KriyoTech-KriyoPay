import { notFound } from "next/navigation";
import { HealthcareWorkspace, type Section } from "../workspace";

const sections = ["revenue", "procurement", "inventory", "import", "reports", "settings"] as const;

export default async function HealthcareSection({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!sections.some((value) => value === section)) notFound();
  return <HealthcareWorkspace section={section as Section} />;
}
