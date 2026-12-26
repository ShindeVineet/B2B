import { MyAreas } from "@/components/dashboard/MyAreas";
import { requirePageUser } from "@/lib/page-auth";
import { portfolio } from "@/lib/leads/portfolio-data";
import { PortfolioDashboard } from "@/components/leads/PortfolioDashboard";
import "@/components/leads/portfolio.css";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ queue?: string }>;
}) {
  const user = await requirePageUser([
    "b2b_head",
    "ground_rep",
    "regional_manager",
    "store_associate",
  ]);
  const { queue } = await searchParams;
  return (
    <>
      <MyAreas user={user} />
      <PortfolioDashboard data={await portfolio(user)} initialQueue={queue} />
    </>
  );
}
