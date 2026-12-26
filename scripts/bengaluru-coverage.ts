import { prisma } from "../src/lib/prisma";
import { portfolio } from "../src/lib/leads/portfolio-data";
import { matches, queues, type Queue } from "../src/lib/leads/portfolio";
async function run() {
  const user=await prisma.user.findFirstOrThrow({where:{role:"b2b_head",active:true},select:{id:true,role:true,name:true,email:true,store_id:true,region:true}});
  const {cards,today}=await portfolio(user);
  console.log(Object.fromEntries((Object.keys(queues) as Queue[]).map(key=>[key,cards.filter(c=>matches(c,key,today)).length])));
  console.log("zones",Object.fromEntries([...new Set(cards.map(c=>c.zone))].map(zone=>[zone,cards.filter(c=>!c.owners.length&&c.zone===zone).length])));
  if(cards.some(c=>c.scout)) throw Error("Scouting leaked into CRM");
  const owners = await prisma.user.findMany({where:{active:true,OR:[
    {calling_leads:{some:{is_scouted:true}}},
    {calling_leads:{some:{activity_logs:{some:{action:"HISTORICAL_CALLER_RESTORED"}}}}}
  ]},select:{id:true,role:true,name:true,email:true,store_id:true,region:true}});
  for(const member of owners) {
    const personal=await portfolio(member);
    if(personal.head || personal.cards.some(c=>c.owners.length!==1 || c.owners[0]!==member.id)) throw Error("Unexpected personal scope");
    console.log("Personal",member.role,"scouting",personal.cards.filter(c=>c.scout).length,"restored",personal.cards.filter(c=>c.restored).length);
  }
  console.log("scouting",cards.filter(c=>c.scout).length,"with owner",cards.filter(c=>c.scout&&c.owners.length).length);
}
run().finally(()=>prisma.$disconnect());
