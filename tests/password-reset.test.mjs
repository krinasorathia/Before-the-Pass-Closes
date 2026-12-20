import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {setupRoles} from '../roles.mjs';
function fixture(t){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec("CREATE TABLE trip_archive(id INTEGER,title TEXT)");
 const team=setupRoles(db,()=>({revision:0,state:{catalog:[],villages:[{id:'Prini',name:'Prini'}]}}),{});
 const api=(path,body,token)=>{let req={headers:{authorization:'Bearer '+token}};
 return team.handle('/api/'+path,body,req,token?team.authorize(req,'/api/'+path):null)};
 const admin=api('login',{role:'admin',password:process.env.SETU_ADMIN_PASSWORD||'Admin24'}).token;
 const user='judge_village', password='InitialPassword1';
 api('register',{username:user,password,role:'village',email:'test@example.invalid',name:'Testing',requested:'Prini'});
 const enable=enable=>api('team',{action:'member',username:user,village:'Prini',enable},admin);
 enable(true);
 const request=(username=user)=>api('password-reset',{action:'request',username});
 const issue=(token=admin)=>api('team',{action:'issue-reset',username:user},token).code;
 const login=(p=password)=>api('login',{role:user,password:p}).token;
 const reset=code=>api('password-reset',{action:'reset',username:user,password:'NewPassword123',code});
 return {api,admin,request,issue,reset,enable,login};
}
test("owner-only issue, single use and revoked session",t=>{
 const {api,admin,request,issue,reset,login}=fixture(t);
 const old=login();
 assert.deepEqual(request(),request('missing'));
 request('admin');
 assert.equal(api('team',{},admin).resets.length,1);
 assert.throws(()=>issue(old));
 const code=issue();request();
 reset(code);assert.throws(()=>reset(code));assert.throws(()=>login());
 assert.throws(()=>api('team',{},old));
 assert.equal(api('team',{},login('NewPassword123')).assignedVillage,'Prini');
});
test('expiry and access changes invalidate codes',t=>{
 const {request,issue,reset,enable}=fixture(t);
 let now=Date.now();t.mock.method(Date,'now',()=>now);
 request();let code=issue();now+=900001;assert.throws(()=>reset(code));
 request();code=issue();enable(false);enable(true);assert.throws(()=>reset(code));
});
test('replacement, failed attempt cap and request rate limit',t=>{
 const {request,issue,reset}=fixture(t);
 request();const old=issue(),code=issue();
 assert.throws(()=>reset(old));for(let n=0;n<4;n++)assert.throws(()=>reset('incorrect'));
 assert.throws(()=>reset(code));
 for(let n=0;n<8;n++)request();assert.throws(()=>request(),/Too many/);
});
