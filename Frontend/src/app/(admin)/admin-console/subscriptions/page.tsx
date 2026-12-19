import Link from "next/link";
import { AdminDataTable } from "../data-table";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ record?: string | string[] }>;
}) {
  const params = await searchParams;
  const record = typeof params.record === "string" ? params.record : "";
  return (
    <>
      {record && (
        <Link
          href="/admin-console/subscriptions"
          className="mb-3 inline-block text-sm font-semibold text-forest hover:underline"
        >
          All subscriptions
        </Link>
      )}
      <AdminDataTable
        title="Subscriptions"
        description="Trial, paid, overdue, and suspended account status."
        endpoint={`/admin/subscriptions${record ? `?record=${encodeURIComponent(record)}` : ""}`}
        columns={[
          "tenant_name",
          "plan_name",
          "status",
          "billing_cycle",
          "starts_at",
          "trial_ends_at",
          "next_billing_at",
          "auto_renew",
        ]}
      />
    </>
  );
}
