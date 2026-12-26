// Read-only ownership reconciliation. Output contains only aggregate counts.
import { PrismaClient } from "@prisma/client";
const p = new PrismaClient();
try {
  const users=await p.user.findMany({select:{id:true,role:true,active:true,store_id:true}});
  const label=id=>{const i=users.findIndex(u=>u.id===id);return i<0?(id?"unknown":"none"):users[i].role+i};
  const rows=await p.lead.findMany({where:{is_scouted:true},select:{
    calling_associate_id:true,assigned_store_id:true,original_data:true,
    activity_logs:{where:{action:{in:["SCOUTING_LEAD_CREATED","SCOUTING_LEAD_REASSIGNED"]}},orderBy:{created_at:"desc"},select:{action:true,actor_id:true,new_value:true}},
    consultations:{select:{rep_id:true}},photos:{select:{owner_id:true}}}});
  const groups={};
  for (const r of rows) {
    const t=r.activity_logs[0];
    const log=JSON.parse(t?.new_value||"{}");
    const key=[label(r.calling_associate_id),label(r.original_data?.created_by),label(t?.actor_id),label(log.owner_id ?? log.calling_associate_id),label(r.photos[0]?.owner_id),label(r.consultations[0]?.rep_id)].join(" / ");
    groups[key]=(groups[key]||0)+1;
  }
  console.log("current / original / latest actor / explicit owner / photo / consultant",groups);
  const where={calling_associate_id:null,assigned_ground_rep_id:null};
  console.log(await p.activityLog.groupBy({by:["action"],where:{lead:where,action:{contains:"ASSIGN"}},_count:true}));
  console.log("No owner",await p.lead.groupBy({by:["intake_team","status"],where,_count:{_all:true,lat:true,assigned_store_id:true}}));
  console.log("Historical evidence",await p.lead.count({where:{...where,consultations:{some:{}}}}),await p.lead.count({where:{...where,follow_up:{active:true}}}));
} finally {await p.$disconnect();}
