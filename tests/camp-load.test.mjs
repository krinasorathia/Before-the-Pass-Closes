import test from 'node:test';
import assert from 'node:assert/strict';
import planner from '../planner.js';
import {planTrip as cloudPlan} from '../index.mjs';
import workflow from '../workflow.js';

test('only requested supplies enter each camp plan, including legacy blank reports',()=>{
 const state={...structuredClone(planner.seed),villages:[
  {id:'A',reports:{water:[0,3],flour:[null,null]}},{id:'B',reports:{flour:[null,4]}}
 ]};
 const plan=planner.planTrip(state);
 assert.deepEqual(plan.rows.map(r=>r.key),['A-water','B-flour']);
 assert.deepEqual(cloudPlan(state),plan);
});
test('an empty dispatch leaves inventory and the manifest untouched',()=>{
 const state={...structuredClone(planner.seed),villages:[{id:'A',reports:{}}],manifest:null};
 const before=structuredClone(state);
 assert.throws(()=>workflow.deliveryAction(state,'dispatch',{},()=>({plan:planner.planTrip(state),order:['A']})),/empty/);
 assert.deepEqual(state,before);
});
