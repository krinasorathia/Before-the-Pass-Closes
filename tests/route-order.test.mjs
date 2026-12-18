import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryOrder} from '../route-order.mjs';
test('later-added on-the-way stop is visited before the first-added destination',()=>{
 assert.deepEqual(deliveryOrder([[0,10,3],[10,0,7],[3,7,0]]),[2,1]);
});
test('directed costs and unreachable roads',()=>{
 assert.deepEqual(deliveryOrder([[0,4,3],[4,0,1],[3,9,0]]),[1,2]);
 assert.throws(()=>deliveryOrder([[0,null],[3,0]]));
});
