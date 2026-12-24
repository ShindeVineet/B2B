import {test} from 'node:test';
import assert from 'node:assert/strict';
import {leadGenSource,LEAD_GEN_SOURCES} from '../src/lib/partners/lead-gen-source';
test('multiple onboarding sources are required and Others needs explanation',()=>{
 assert.throws(()=>leadGenSource({}));
 assert.throws(()=>leadGenSource({lead_gen_source:'Others'}));
 assert.deepEqual(leadGenSource({lead_gen_source:['GT Direct','Referral'],lead_gen_source_other:'ignored'}),{lead_gen_source:'GT Direct, Referral',lead_gen_source_other:null});
 assert.deepEqual(leadGenSource({lead_gen_source:'Others',lead_gen_source_other:' Campaign '}),{lead_gen_source:'Others',lead_gen_source_other:'Campaign'});
 for(const source of LEAD_GEN_SOURCES.filter(s=>s!=='Others')) assert.equal(leadGenSource({lead_gen_source:source,lead_gen_source_other:'ignored'}).lead_gen_source_other,null);
});
