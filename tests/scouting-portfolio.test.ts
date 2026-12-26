import test from "node:test";
import assert from "node:assert/strict";
import { ownerIds, matches, placement, type Card } from "../src/lib/leads/portfolio";

const base:Card = {
  id:"1",code:"LD-1",company:"Shop",source:"Referral",pin:"",zone:"South",area:"South 1",owners:[],
  store:null,created:"2026-12-01",interest:"High",due:"2026-12-25",consulted:false,booked:false,
  visited:false,won:false,closed:false,scout:false,ready:true,mapped:true,restored:false,
};
test("field and calling ownership are independent, with no double count",()=>{
  assert.deepEqual(ownerIds(null,null),[]);
  assert.deepEqual(ownerIds("a","a"),["a"]);
  assert.deepEqual(ownerIds("a","b"),["a","b"]);
  assert.equal(matches({...base,owners:ownerIds(null,"a")},"unassigned","2026-12-25"),false);
});
test("assignment queues partition unowned leads",()=>{
  for(const c of [base,{...base,ready:false},{...base,ready:false,mapped:false}]){
    assert.equal((["ready","manager","review"] as const).filter(k=>matches(c,k,"2026-12-25")).length,1);
  }
});
test("PIN-only estimates and mapping issues do not supply a field assignment point",()=>{
  const p={lat:13.17,lng:77.70,pin_code:"562149"};
  assert.equal(placement(p).mapped,true);
  assert.equal(placement({...p,geocode_source:"pincode_dataset"}).mapped,false);
  assert.equal(placement({...p,geocode_status:"mapping_issue"}).mapped,false);
});
test("callbacks exclude converted, booked and declined records",()=>{
  assert.ok(matches(base,"due","2026-12-25"));
  for(const change of [{won:true},{closed:true},{booked:true}]) {
    assert.equal(matches({...base,...change},"due","2026-12-25"),false);
  }
  assert.equal(matches({...base,visited:true},"invite","2026-12-25"),false);
});
