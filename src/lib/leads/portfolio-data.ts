import { prisma } from "@/lib/prisma";
import type { AuthUser } from "@/lib/auth";
import { getLeadFilterForUser } from "@/lib/permissions";
import { consultationLevel, ownerIds, placement, type Card } from "./portfolio";
import { indiaDate } from "@/lib/scouting/worklist";

import pins from "@/data/pincode-area-mapping.json";
import type { Prisma } from "@prisma/client";

export const bengaluru: Prisma.LeadWhereInput = { OR:[
  {lat:{gte:12.69,lt:13.30},lng:{gte:77.30,lt:77.94}},
  {pin_code:{startsWith:"560"}},{pin_code:{in:[...Object.keys(pins),"562149"]}},
  ...["Bangalore","Bengaluru"].flatMap(value=>[
    {address:{contains:value,mode:"insensitive" as const}},
    {region:{contains:value,mode:"insensitive" as const}},
  ]),

] };

export async function portfolio(user:AuthUser) {
  const head = ["super_admin","b2b_head"].includes(user.role);
  const where:Prisma.LeadWhereInput={AND:[getLeadFilterForUser(user),{is_scouted:false},bengaluru,
    ...(head?[]:[{OR:[{assigned_ground_rep_id:user.id},{calling_associate_id:user.id}]}])]};
  const [records,staff,stores]=await Promise.all([
    prisma.lead.findMany({where, orderBy:{created_at:"desc"},select:{
      id:true,lead_code:true,is_scouted:true,intake_team:true,company_name:true,
      lead_source:true,created_at:true,assigned_store_id:true,assigned_ground_rep_id:true,calling_associate_id:true,
      pin_code:true,lat:true,lng:true,geocode_source:true,geocode_status:true,status:true,
      consultations:{orderBy:[{visit_date:"desc"},{created_at:"desc"}],take:1,select:{interest_level:true}},
      follow_up:{select:{active:true,due_date:true}},
      store_visits:{where:{status:{in:["completed","scheduled"]}},select:{status:true}},
      partners:{where:{partner_status:"active"},take:1,select:{id:true}},
      activity_logs:{where:{action:"HISTORICAL_CALLER_RESTORED"},take:1,select:{id:true}},
    }}),
    prisma.user.findMany({where:head?{}:{id:user.id},orderBy:{name:"asc"},select:{id:true,name:true,store_id:true,active:true,role:true}}),
    prisma.store.findMany({where:{active:true,...(!head?{id:user.store_id || ""}:{})},select:{id:true,name:true}}),
  ]);
  const cards:Card[]=records.map(row=>{
    const whereLocated=placement(row);
    const owners=ownerIds(row.assigned_ground_rep_id,row.calling_associate_id);
    const interest=consultationLevel(row.consultations[0]?.interest_level);
    const won=row.partners.length>0;
    const closed=["Closed-Lost","Closed-Won","Converted","Lost","onboarded"].includes(row.status)||interest==="Declined";
    return {id:row.id,code:row.lead_code,company:row.company_name,
      source:row.lead_source||"Unknown",owners:head?owners:owners.filter(id=>id===user.id),store:row.assigned_store_id,
      created:indiaDate(row.created_at),interest,consulted:!!row.consultations.length,
      due:row.follow_up?.active?row.follow_up.due_date.toISOString().slice(0,10):"",
      visited:row.store_visits.some(v=>v.status==="completed"),booked:row.store_visits.some(v=>v.status==="scheduled"),
      scout:row.is_scouted,won,closed,...whereLocated,restored:!!row.activity_logs.length,
      ready:!owners.length && row.intake_team==="ground" && !row.is_scouted && row.status==="New" &&
        whereLocated.mapped && !won && !closed && !row.consultations.length && !row.follow_up?.active && !row.store_visits.length &&
        row.lead_source?.toLowerCase()!=="houz",
    };
  });
  return {cards,staff,stores,head,canAssign:user.role==="b2b_head",today:indiaDate(),name:user.name};
}
export type Portfolio=Awaited<ReturnType<typeof portfolio>>;
