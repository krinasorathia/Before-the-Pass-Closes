import { randomBytes, randomUUID, createHash, timingSafeEqual, scryptSync } from "node:crypto";

export function recovery(db,sessions) {
  const active = new Map();
  const clients = new Map();
  const lifetime=15*60*1000;
  const digest = value => createHash("sha256").update(value).digest();
  const member = db.prepare("SELECT username FROM members WHERE username=? AND enabled=1 AND role IN ('driver','village','dispatcher')");
  const update = db.prepare("UPDATE members SET hash=?,salt=? WHERE username=? AND enabled=1 AND role IN ('driver','village','dispatcher')");
  const invalid = () => { throw Error("Invalid or expired code. Check the username or request a new code."); };
  const expire = () => {
    const now = Date.now();
    for (const [key,r] of active) if (r.until <= now) active.delete(key);
    for (const [key,r] of clients) if (r.until <= now) clients.delete(key);
  };
  function handle(body,req) {
    expire();
    const peer = req.headers['x-real-ip'] || req.socket?.remoteAddress || 'local';
    let limiter = clients.get(peer);
    if(!limiter){
      if(clients.size>=5000) throw Error("Please try again later.");
      limiter = {until:Date.now()+60000,count:0};
      clients.set(peer,limiter);
    }
    if(++limiter.count>15) throw Error("Too many attempts. Wait one minute and try again.");
    const name=String(body.username||'').trim().toLowerCase().slice(0,36);
    if(body.action==="request"){
      if(member.get(name) && !active.has(name))
        active.set(name,{until:Date.now()+3600000});
      return {ok:true};
    }
    if(body.action!=="reset")invalid();
    const r=active.get(name);
    const entered=digest(String(body.code||'').trim());
    if(!r?.hash || !timingSafeEqual(entered,r.hash)){
      if(r?.hash && ++r.failures>=5)active.delete(name);
      invalid();
    }
    if(typeof body.password!=="string"||body.password.length<12||body.password.length>128)
      throw Error("Use 12 to 128 characters.");
    const salt=randomUUID();
    const hash=scryptSync(body.password,salt,64).toString('hex');
    const result=update.run(hash,salt,name);
    active.delete(name);
    if(!result.changes)invalid();
    for(const [token,s] of sessions) if(s.username===name)sessions.delete(token);
    return {ok:true};
  }
  function issue(name,req){
    expire();
    const owner=sessions.get(req.headers.authorization?.slice(7));
    if(owner?.username!=='admin'||owner.role!=='admin'||owner.expiry<=Date.now())
      throw Error("Only the server administrator can issue a code.");
    if(!active.has(name)||!member.get(name)) throw Error("No pending request. Refresh accounts.");
    const code=randomBytes(16).toString('hex');
    active.set(name,{hash:digest(code),until:Date.now()+lifetime,failures:0});
    return {code};
  }
  function list(){
    expire();
    return Array.from(active,([username,r])=>({username,issued:!!r.hash}));
  }
  return {handle,issue,list,clear:name=>active.delete(name)};
}
