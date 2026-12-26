// Run with node --env-file=.env scripts/reconcile-bengaluru-owners.mjs [--apply]
// Never infer a staff member from the customer's owner_name or an import operator.
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
const apply = process.argv.includes("--apply");
const where = {
  calling_associate_id:null, assigned_ground_rep_id:null, is_scouted:false,
  lat:{gte:12.69,lt:13.30},lng:{gte:77.30,lt:77.94},
  OR:[{consultations:{some:{}}},{follow_up:{active:true}},{call_logs:{some:{}}}],
};
async function reconcile(tx) {
  const candidates = await tx.lead.findMany({where, select:{
    id:true,lead_code:true,assigned_store_id:true,updated_at:true,
    consultations:{select:{rep_id:true}},call_logs:{select:{actor_id:true}},
    follow_up:{select:{rep_id:true,active:true}},
    activity_logs:{where:{action:{contains:"ASSIGN"}},select:{action:true}},
  }});
  const staff = await tx.user.findMany({where:{active:true, role:"store_associate"},select:{id:true,store_id:true}});
  const report={review:0,matched:0,confirmed:0,updated:0};
  for (const c of candidates) {
    const ids = new Set([...c.consultations.map(x=>x.rep_id), ...c.call_logs.map(x=>x.actor_id),
      ...(c.follow_up?.active?[c.follow_up.rep_id]:[])]);
    const person=staff.find(s=>ids.has(s.id));
    if (ids.size!==1 || !person || c.activity_logs.length || (c.assigned_store_id && person.store_id!==c.assigned_store_id)
        || (!c.consultations.length && !c.follow_up?.active)) {report.review++;continue;}
    report.matched++;
    if (c.follow_up?.active || c.call_logs.length) report.confirmed++;
    if (!apply) continue;
    const result=await tx.lead.updateMany({where:{...where,id:c.id,updated_at:c.updated_at},data:{calling_associate_id:person.id}});
    if (result.count!==1) throw Error("Owner changed during reconciliation");
    await tx.activityLog.create({data:{lead_id:c.id,action:"HISTORICAL_CALLER_RESTORED",
      old_value:JSON.stringify({calling_associate_id:null}),
      new_value:JSON.stringify({calling_associate_id:person.id,consultations:c.consultations.length,
        calls:c.call_logs.length,active_callback:!!c.follow_up?.active})}});
    report.updated++;
  }
  return report;
}
try {
  console.log(apply?"Applied":"Preview",await db.$transaction(reconcile,{isolationLevel:"Serializable",timeout:30000}));
} finally {await db.$disconnect();}
