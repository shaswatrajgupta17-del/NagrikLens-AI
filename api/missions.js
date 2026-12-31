import { db } from 'hatchable';
export const access='public';
export const methods=['GET','POST','PATCH'];
export default async function(req,res){
 try{
  if(req.method==='GET'){const {rows}=await db.query('SELECT * FROM missions ORDER BY created_at DESC LIMIT 100');return res.json({ok:true,missions:rows});}
  if(req.method==='PATCH'){
   const id=Number(req.body?.mission_id);if(!id)return res.status(400).json({ok:false,error:'Choose a mission.'});
   const {rows}=await db.query("UPDATE missions SET status='in_progress' WHERE id=$1 AND status='assigned' RETURNING *",[id]);
   if(!rows.length)return res.status(409).json({ok:false,error:'Mission is not available to start.'});
   return res.json({ok:true,mission:rows[0]});
  }
  const b=req.body||{},key=String(b.candidate_key||'');
  if(!/^OBS-[0-9]+$/.test(key))return res.status(400).json({ok:false,error:'Choose a valid inspection candidate.'});
  const {rows:obs}=await db.query('SELECT o.*,w.name AS ward_name,n.name AS neighbourhood_name,n.reporting_access FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id WHERE o.id=$1',[Number(key.slice(4))]);
  if(!obs.length)return res.status(404).json({ok:false,error:'Candidate not found.'});
  const o=obs[0],{rows:active}=await db.query('SELECT id FROM missions WHERE candidate_key=$1 LIMIT 1',[key]);
  if(active.length)return res.status(409).json({ok:false,error:'This candidate already has a mission record.'});
  const missionType=String(b.mission_type|| (Number(o.reporting_access)<40?'Blind Spot Inspection':['Waste','Drainage'].includes(o.category)?'Sanitation Scout':'Blind Spot Inspection'));
  if(!['Blind Spot Inspection','Duplicate Detective','Sanitation Scout'].includes(missionType))return res.status(400).json({ok:false,error:'Invalid mission type.'});
  const {rows}=await db.query('INSERT INTO missions (candidate_key,title,ward_name,neighbourhood_name,category,latitude,longitude,priority_score,assigned_to,mission_type) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[key,missionType+': '+o.category+' concern',o.ward_name,o.neighbourhood_name,o.category,o.latitude,o.longitude,Number(b.priority_score||65),String(b.assigned_to||'Field team').slice(0,80),missionType]);
  return res.status(201).json({ok:true,mission:rows[0]});
 }catch(e){return res.status(500).json({ok:false,error:'Could not create or update mission.',detail:String(e.message||e)});}
}