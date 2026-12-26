import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import { prisma } from "@/lib/prisma";
import { getLeadFilterForUser } from "@/lib/permissions";
import RecordDetail from "@/components/leads/RecordDetail";

export default async function CrmRecord(props:{
  params:Promise<{id:string}>; searchParams:Promise<{context?:string; open?:string}>;
}) {
  const user=await requirePageUser();
  const {id}=await props.params;
  const exists=await prisma.lead.findFirst({where:{id,is_scouted:true,AND:[getLeadFilterForUser(user)]},select:{id:true}});
  if (exists) {
    const {open}=await props.searchParams;
    redirect("/scouting/records/"+id+(open?"?open="+encodeURIComponent(open):""));
  }
  return <RecordDetail {...props}/>;
}
