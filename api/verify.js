import { db } from 'hatchable';
import { requireStaff, audit } from 'lib/civic.js';
export const access='user';
export const methods=['POST'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res,['municipal_admin','department_head','ward_officer','supervisor','field_worker']);if(!ctx)return;
  const b=req.body||{},id=Number(b.mission_id),outcome=String(b.outcome||''),note=String(b.note||'').trim();
  if(!id||!['confirmed','not_found','revisit'].includes(outcome))return res.status(400).json({ok:false,error:'Choose a mission and a valid inspection outcome.'});
  if(note.length<8)return res.status(400).json({ok:false,error:'Add a short inspection note (at least 8 characters).'});
  const {rows:mission}=await db.query('SELECT * FROM missions WHERE id=$1',[id]);
  if(!mission.length)return res.status(404).json({ok:false,error:'Mission not found.'});
  const m=mission[0],{user,roles}=ctx;
  const {rows:ward}=await db.query('SELECT id FROM wards WHERE name=$1 LIMIT 1',[m.ward_name]);
  if(!ward.length||!roles.some(r=>r.role==='municipal_admin'||Number(r.ward_id)===Number(ward[0].id)))return res.status(403).json({ok:false,error:'This mission is outside your assigned ward.'});
  const status=outcome==='confirmed'?'verified_issue':outcome==='not_found'?'not_found':'needs_review';
  const {rows:accessRows}=await db.query('SELECT n.reporting_access FROM neighbourhoods n JOIN wards w ON w.id=n.ward_id WHERE n.name=$1 AND w.name=$2 LIMIT 1',[m.neighbourhood_name,m.ward_name]);
  const lowAccess=Number(accessRows[0]?.reporting_access??100)<40;
  const points=outcome==='confirmed'?10+(lowAccess?8:0):0;
  const badges=outcome==='confirmed'?['Field Scout',...(lowAccess?['Coverage Champion']:[])]:outcome==='revisit'?['Follow-up Needed']:[];
  await db.query('INSERT INTO mission_verifications (mission_id,outcome,note) VALUES ($1,$2,$3)',[id,outcome,note]);
  const {rows}=await db.query('UPDATE missions SET status=$1,outcome=$2,note=$3,points_awarded=$4,badges=$5 WHERE id=$6 RETURNING *',[status,outcome,note,points,badges,id]);
  await audit(user.id,'verify_wardquest_mission','mission',id,{outcome,low_access_bonus:lowAccess});
  return res.json({ok:true,mission:rows[0],message:outcome==='confirmed'?(lowAccess?'Inspection confirmed. 18 points awarded, including the low-access coverage bonus.':'Inspection confirmed. 10 points awarded.'):'Inspection result saved.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not save verification.',detail:String(e.message||e)});}
}