import { CallerAnalytics } from "@/components/dashboard/CallerAnalytics";
import { MyAreas } from "@/components/dashboard/MyAreas";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/workspace/PageHeader";
import { RoleDashboard } from "@/components/dashboard/RoleDashboard";
import { requirePageUser } from "@/lib/page-auth";
import { DashboardSearch } from "@/components/dashboard/DashboardSearch";
export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const user = await requirePageUser();
  if (user.role === "ground_rep") redirect("/rep-portal");
  return (
    <div className="workspace-page space-y-5">
      <PageHeader
        title="Dashboard"
        description={
          user.role === "store_associate"
            ? `Welcome, ${user.name}. Manage calls, walk-ins and expected store visits.`
            : `Welcome, ${user.name}. Track consultations, onboarding and scheduled visits.`
        }
      />
      <DashboardSearch />
      {user.role === "store_associate" && (
        <CallerAnalytics user={user} range={(await searchParams).days} />
      )}
      <MyAreas user={user} />
      <RoleDashboard role={user.role} />
    </div>
  );
}
