// multi-family mock of the bits of supabase-js the app uses. State lives in localStorage.mock2
window.supabase={createClient(){
const ld=()=>JSON.parse(localStorage.mock2||'{"hh":{},"mem":{},"kv":{},"users":{}}'),sv=x=>localStorage.mock2=JSON.stringify(x);
const me=()=>sessionStorage.mocksess||null;
const myHH=db=>db.mem[me()]||null;
const subs=[];
window.addEventListener('storage',e=>{if(e.key!=='mockevt'||!e.newValue)return;const ev=JSON.parse(e.newValue);subs.forEach(s=>s(ev))});
const emit=ev=>{localStorage.mockevt=JSON.stringify(Object.assign({},ev,{n:Math.random()}))};
const info=(db,id)=>id?{id,name:db.hh[id].name,code:db.hh[id].code,legacy:!!db.hh[id].legacy}:null;
return{
 auth:{getSession:async()=>({data:{session:me()?{user:{email:me()}}:null}}),
  signInWithPassword:async({email,password})=>{const db=ld();if(db.users[email]===password){sessionStorage.mocksess=email;return{data:{user:{email}}}}return{error:{message:'bad'}}},
  signUp:async({email,password})=>{const db=ld();if(db.users[email])return{error:{message:'User already registered'}};db.users[email]=password;sv(db);
    if(localStorage.mockconfirm)return{data:{user:{email},session:null}};sessionStorage.mocksess=email;return{data:{user:{email},session:{}}}},
  signOut:async()=>{delete sessionStorage.mocksess}},
 rpc:async(fn,a)=>{const db=ld();const h=myHH(db);
  if(fn==='my_household')return{data:info(db,h)};
  if(fn==='create_household'){if(h)return{error:{message:'already in a family'}};const id='h'+Math.random().toString(36).slice(2,8),code=Math.random().toString(36).slice(2,8).toUpperCase();
    db.hh[id]={name:a.p_name||'My family',code};db.mem[me()]=id;db.kv[id]={'people:all':a.p_people.map((n,i)=>({id:'p'+(i+1),n}))};sv(db);return{data:info(db,id)}}
  if(fn==='join_household'){if(h)return{error:{message:'already in a family'}};const id=Object.keys(db.hh).find(i=>db.hh[i].code===a.p_code.toUpperCase());if(!id)return{error:{message:"That family code didn't match."}};db.mem[me()]=id;sv(db);return{data:info(db,id)}}
  return{data:null}},
 from(){return{
  select(){return{eq:async(c,hid)=>{const db=ld();if(hid!==myHH(db))return{data:[]};return{data:Object.entries(db.kv[hid]||{}).map(([k,v])=>({k,v}))}}}},
  upsert:async rows=>{const db=ld(),h=myHH(db);for(const r of rows){if(r.household_id!==h)return{error:{message:'rls'}}}
    rows.forEach(r=>{(db.kv[h]=db.kv[h]||{})[r.k]=r.v});sv(db);rows.forEach(r=>emit({eventType:'UPDATE',new:{household_id:h,k:r.k,v:r.v}}));return{}}}},
 channel(){const ch={f:null,on(a,b,fn){const want=(b.filter||'').split('eq.')[1];subs.push(ev=>{if(ev.new&&ev.new.household_id!==want)return;fn(ev)});return ch},subscribe(){return ch}};return ch}}}};
