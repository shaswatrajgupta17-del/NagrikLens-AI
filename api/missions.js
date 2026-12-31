import { db } from 'hatchable';
import { requireStaff, audit } from 'lib/civic.js';
export const access='public';
export const methods=['GET','POST','PATCH'];
export default async function(req,res){
 try{
  if(req.method==='GET'){const {rows}=await db.query('SELECT id,candidate_key,title,ward_name,neighbourhood_name,category,latitude,longitude,priority_score,status,assigned_to,created_at,mission_type FROM missions ORDER BY created_at DESC LIMIT 100');return res.json({ok:true,missions:rows});}
  const ctx=await requireStaff(req,res,['municipal_admin','department_head','ward_officer','supervisor']);if(!ctx)return;
  if(req.method==='PATCH'){ 
   const id=Number(req.body?.mission_id);if(!id)return res.status(400).json({ok:false,error:'Choose a mission.'});
   const {rows:mission}=await db.query('SELECT * FROM missions WHERE id=$1',[id]);if(!mission.length)return res.status(404).json({ok:false,error:'Mission not found.'});
   const {rows:ward}=await db.query('SELECT id FROM wards WHERE name=$1 LIMIT 1',[mission[0].ward_name]);
   if(!ward.length||!ctx.roles.some(r=>r.role==='municipal_admin'||(r.ward_id&&Number(r.ward_id)===Number(ward[0].id))))return res.status(403).json({ok:false,error:'Mission is outside your assigned ward.'});
   const {rows}=await db.query("UPDATE missions SET status='in_progress' WHERE id=$1 AND status='assigned' RETURNING *",[id]);
   if(!rows.length)return res.status(409).json({ok:false,error:'Mission is not available to start.'});
   await audit(ctx.user.id,'start_wardquest_mission','mission',id,{});
   return res.json({ok:true,mission:rows[0]});
  }
  const b=req.body||{},key=String(b.candidate_key||'');
  if(!/^OBS-[0-9]+$/.test(key))return res.status(400).json({ok:false,error:'Choose a valid inspection candidate.'});
  const {rows:obs}=await db.query('SELECT o.*,w.name AS ward_name,n.name AS neighbourhood_name,n.reporting_access FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id WHERE o.id=$1',[Number(key.slice(4))]);
  if(!obs.length)return res.status(404).json({ok:false,error:'Candidate not found.'});
  const o=obs[0];if(/simulated demo data|synthetic demo/i.test(String(o.source_type||'').toLowerCase()))return res.status(409).json({ok:false,error:'This observation is labelled synthetic demo data and cannot create a real field mission. Use a verified operational observation instead.'});
  if(!ctx.roles.some(r=>r.role==='municipal_admin'||(r.ward_id&&Number(r.ward_id)===Number(o.ward_id))))return res.status(403).json({ok:false,error:'Candidate is outside your assigned ward.'});
  const {rows:active}=await db.query('SELECT id FROM missions WHERE candidate_key=$1 LIMIT 1',[key]);
  if(active.length)return res.status(409).json({ok:false,error:'This candidate already has a mission record.'});
  const missionType=String(b.mission_type|| (Number(o.reporting_access)<40?'Blind Spot Inspection':['Waste','Drainage'].includes(o.category)?'Sanitation Scout':'Blind Spot Inspection'));
  if(!['Blind Spot Inspection','Duplicate Detective','Sanitation Scout','Streetlight Check','Drainage Watch','Road Safety Observer','Resolution Verification','Neighbourhood Coverage Mission'].includes(missionType))return res.status(400).json({ok:false,error:'Invalid mission type.'});
  const {rows}=await db.query('INSERT INTO missions (candidate_key,title,ward_name,neighbourhood_name,category,latitude,longitude,priority_score,assigned_to,mission_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[key,missionType+': '+o.category+' concern',o.ward_name,o.neighbourhood_name,o.category,o.latitude,o.longitude,Number(b.priority_score||65),String(b.assigned_to||'Field team').slice(0,80),missionType]);
  await audit(ctx.user.id,'create_wardquest_mission','mission',rows[0].id,{candidate_key:key});
  return res.status(201).json({ok:true,mission:rows[0]});
 }catch(e){return res.status(500).json({ok:false,error:'Could not create or update mission.',detail:String(e.message||e)});}
}