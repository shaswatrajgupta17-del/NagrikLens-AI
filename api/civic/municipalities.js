import { db } from 'hatchable';
import { requireStaff, audit } from 'lib/civic.js';
export const access='public';
export const methods=['GET','POST'];
export default async function(req,res){
 try{
  if(req.method==='GET'){
   const {rows}=await db.query('SELECT id,code,name,city,state,country,timezone,authority_label,boundary_source,data_status,integration_status FROM municipalities WHERE active=TRUE ORDER BY name');
   return res.json({ok:true,municipalities:rows});
  }
  const ctx=await requireStaff(req,res,['municipal_admin']);if(!ctx)return;
  const b=req.body||{},code=String(b.code||'').trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,40),name=String(b.name||'').trim().slice(0,160),city=String(b.city||'').trim().slice(0,100),state=String(b.state||'').trim().slice(0,100);
  if(code.length<3||name.length<3||city.length<2||state.length<2)return res.status(400).json({ok:false,error:'Municipality code, name, city and state are required.'});
  const {rows}=await db.query('INSERT INTO municipalities(code,name,city,state,country,timezone,authority_label,boundary_source,data_status) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',
   [code,name,city,state,String(b.country||'India').slice(0,80),String(b.timezone||'Asia/Kolkata').slice(0,80),String(b.authority_label||'').slice(0,160),String(b.boundary_source||'').slice(0,300),String(b.data_status||'reference_only')]);
  await audit(ctx.user.id,'create_municipality_configuration','municipality',rows[0].id,{code});
  return res.status(201).json({ok:true,municipality:rows[0]});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load or configure municipality.',detail:String(e.message||e)});}
}