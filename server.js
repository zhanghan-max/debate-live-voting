const express=require("express"),http=require("http"),{Server}=require("socket.io"),QR=require("qrcode"),fs=require("fs"),path=require("path");
const {Pool}=require("pg");
const PORT=process.env.PORT||3000, PIN=process.env.ADMIN_PIN||"change-this-pin", DATA=path.join(__dirname,"data.json");
const defaults={title:"你支持哪支辩论队？",subtitle:"扫码投票 · 实时见证现场选择",options:[{id:"affirmative",name:"正方 · 答辩队",shortName:"答辩队",color:"red"},{id:"negative",name:"反方 · 说得都对",shortName:"说得都对",color:"blue"}],status:"closed",voters:{}};
let state={...defaults,voters:{}};
const pool=process.env.DATABASE_URL?new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL.includes("localhost")?false:{rejectUnauthorized:false}}):null;
function saveLocal(){fs.writeFileSync(DATA,JSON.stringify(state,null,2));}
async function init(){
 if(pool){
  await pool.query(`CREATE TABLE IF NOT EXISTS poll_config(id integer primary key, title text not null, subtitle text, options jsonb not null, status text not null)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS poll_votes(token text primary key, option_id text not null, created_at timestamptz default now())`);
  const q=await pool.query("SELECT * FROM poll_config WHERE id=1");
  if(q.rows[0]){const r=q.rows[0];state={...state,title:r.title,subtitle:r.subtitle,options:r.options,status:r.status};}
  else await persistConfig();
 }else if(fs.existsSync(DATA)){try{state={...state,...JSON.parse(fs.readFileSync(DATA,"utf8"))};}catch{}}
}
async function persistConfig(){if(pool)await pool.query("INSERT INTO poll_config(id,title,subtitle,options,status) VALUES(1,$1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET title=EXCLUDED.title,subtitle=EXCLUDED.subtitle,options=EXCLUDED.options,status=EXCLUDED.status",[state.title,state.subtitle,JSON.stringify(state.options),state.status]);else saveLocal();}
async function tally(){
 if(pool){const q=await pool.query("SELECT option_id,count(*)::int AS n FROM poll_votes GROUP BY option_id");const c={};state.options.forEach(o=>c[o.id]=0);q.rows.forEach(r=>{c[r.option_id]=r.n});return c;}
 const c={};state.options.forEach(o=>c[o.id]=0);Object.values(state.voters).forEach(id=>{if(c[id]!==undefined)c[id]++});return c;
}
async function snapshot(){const counts=await tally(),total=Object.values(counts).reduce((a,b)=>a+b,0);return {title:state.title,subtitle:state.subtitle,options:state.options,status:state.status,counts,total,percentages:Object.fromEntries(state.options.map(o=>[o.id,total?Math.round(counts[o.id]/total*1000)/10:0])),updatedAt:Date.now()};}
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.json({limit:"100kb"}));app.use(express.static(path.join(__dirname,"public")));
const ready=init();
function admin(req,res,next){if((req.get("x-admin-pin")||req.body?.pin)!==PIN)return res.status(401).json({error:"管理口令不正确"});next();}
async function emit(){const s=await snapshot();io.emit("state",s);return s;}
app.get("/api/state",async(req,res)=>{await ready;res.json(await snapshot());});
app.get("/api/qr",async(req,res)=>{const url=String(req.query.url||"");if(!/^https?:\/\//i.test(url))return res.status(400).json({error:"需要完整网址"});res.json({dataUrl:await QR.toDataURL(url,{width:360,margin:2,errorCorrectionLevel:"H"})});});
app.post("/api/vote",async(req,res)=>{await ready;if(state.status!=="open")return res.status(409).json({error:"当前未开放投票或投票已结束"});const {token,optionId}=req.body||{};if(typeof token!=="string"||token.length<12||token.length>120)return res.status(400).json({error:"设备标识无效"});if(!state.options.some(o=>o.id===optionId))return res.status(400).json({error:"投票选项不存在"});
 try{if(pool)await pool.query("INSERT INTO poll_votes(token,option_id) VALUES($1,$2)",[token,optionId]);else{if(state.voters[token])return res.status(409).json({error:"这台设备已经投过票"});state.voters[token]=optionId;saveLocal();}}
 catch(e){if(e.code==="23505")return res.status(409).json({error:"这台设备已经投过票，每台设备限投一次"});throw e;}
 const s=await emit();res.json({ok:true,state:s});});
for(const action of ["start","pause","close"]){app.post("/api/admin/"+action,admin,async(req,res)=>{await ready;state.status=action==="start"?"open":action==="pause"?"paused":"closed";await persistConfig();res.json(await emit());});}
app.post("/api/admin/reset",admin,async(req,res)=>{await ready;if(pool)await pool.query("DELETE FROM poll_votes");else state.voters={};state.status="closed";await persistConfig();res.json(await emit());});
app.post("/api/admin/settings",admin,async(req,res)=>{await ready;const {title,subtitle,optionA,optionB}=req.body||{};if(![title,optionA,optionB].every(v=>typeof v==="string"&&v.trim()))return res.status(400).json({error:"标题和双方名称不能为空"});if(state.status==="open")return res.status(409).json({error:"请先暂停或结束投票"});state.title=title.trim().slice(0,80);state.subtitle=(subtitle||"").trim().slice(0,120);state.options=[{id:"affirmative",name:"正方 · "+optionA.trim().slice(0,30),shortName:optionA.trim().slice(0,30),color:"red"},{id:"negative",name:"反方 · "+optionB.trim().slice(0,30),shortName:optionB.trim().slice(0,30),color:"blue"}];if(pool)await pool.query("DELETE FROM poll_votes");else state.voters={};await persistConfig();res.json(await emit());});
io.on("connection",async s=>{await ready;s.emit("state",await snapshot());});
app.get("/health",(req,res)=>res.json({ok:true,database:!!pool}));
server.listen(PORT,"0.0.0.0",()=>console.log("Debate voting server on "+PORT));