import { db } from 'hatchable';
import { requireStaff, routeReport, audit, notifyUser } from 'lib/civic.js';
export const access='user';
export const methods=['GET','POST'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res,['municipal_admin','department_head','ward_officer','supervisor','support_staff']);if(!ctx)return;
  const {user,roles}=ctx;
  if(req.method==='GET'){
   const reportId=Number(req.query?.report_id);
   if(!Number.isInteger(reportId)||reportId<=0)return res.status(400).json({ok:false,error:'Provide a report ID.'});
   const {rows:r}=await db.query('SELECT r.id,r.ward_id,a.department_id FROM reports r LEFT JOIN LATERAL(SELECT department_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1)a ON TRUE WHERE r.id=$1',[reportId]);
   if(!r.length)return res.status(404).json({ok:false,error:'Request not found.'});
   if(!roles.some(x=>x.role==='municipal_admin'||Number(x.ward_id)===Number(r[0].ward_id)||Number(x.department_id)===Number(r[0].department_id)))return res.status(403).json({ok:false,error:'This request is outside your scope.'});
   const {rows}=await db.query('SELECT id,caller_name,caller_phone,consent_to_contact,call_timestamp,operator_note,created_at FROM call_center_intakes WHERE report_id=$1 ORDER BY created_at DESC',[reportId]);
   return res.json({ok:true,intakes:rows});
  }
  const b=req.body||{},description=String(b.description||'').trim(),category=String(b.category||''),ward=Number(b.ward_id),neighbourhood=Number(b.neighbourhood_id),lat=Number(b.latitude),lng=Number(b.longitude),consent=b.consent_to_contact===true;
  if(description.length<8||description.length>500)return res.status(400).json({ok:false,error:'Issue description must be 8–500 characters.'});
  if(!['Waste','Drainage','Road','Streetlight','Other'].includes(category))return res.status(400).json({ok:false,error:'Choose a configured core civic category.'});
  if(!Number.isInteger(ward)||ward<=0||!Number.isInteger(neighbourhood)||neighbourhood<=0||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)return res.status(400).json({ok:false,error:'Choose a valid ward, locality and map location.'});
  const {rows:area}=await db.query('SELECT n.id FROM neighbourhoods n WHERE n.id=$1 AND n.ward_id=$2',[neighbourhood,ward]);
  if(!area.length)return res.status(400).json({ok:false,error:'The selected locality does not belong to the selected ward.'});
  const callTimestamp=b.call_timestamp?new Date(b.call_timestamp):new Date();
  if(!Number.isFinite(callTimestamp.getTime()))return res.status(400).json({ok:false,error:'Enter a valid call date and time.'});
  const callerName=String(b.caller_name||'').trim().slice(0,100),callerPhone=String(b.caller_phone||'').trim().slice(0,30);
  if(!consent&&(callerName||callerPhone))return res.status(400).json({ok:false,error:'Caller name and phone can only be stored when the caller explicitly consents.'});
  const title=String(b.title||description.slice(0,100)).trim().slice(0,160),code='NL-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,8).toUpperCase();
  const severity=Math.min(5,Math.max(1,Number(b.severity)||3));
  const {rows}=await db.query(`INSERT INTO reports(report_code,ward_id,neighbourhood_id,category,description,latitude,longitude,status,channel,title,subcategory,address,landmark,anonymous_public,public_visible,severity)
    VALUES($1,$2,$3,$4,$5,$6,$7,'received','Helpline',$8,$9,$10,$11,TRUE,TRUE,$12) RETURNING *`,
   [code,ward,neighbourhood,category,description,lat,lng,title,String(b.subcategory||'').slice(0,100)||null,String(b.address||'').slice(0,250)||null,String(b.landmark||'').slice(0,200)||null,severity]);
  const r=rows[0];
  await db.query('INSERT INTO request_status_history(report_id,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,TRUE,$4,$5)',[r.id,'received','Helpline report entered by an authorised call-centre operator.',user.id,roles[0].role]);
  await db.query('INSERT INTO call_center_intakes(report_id,operator_user_id,caller_name,caller_phone,consent_to_contact,call_timestamp,operator_note) VALUES($1,$2,$3,$4,$5,$6,$7)',
   [r.id,user.id,consent?callerName||null:null,consent?callerPhone||null:null,consent,callTimestamp.toISOString(),String(b.operator_note||'').slice(0,500)]);
  const assigned=await routeReport(r,user.id);
  await audit(user.id,'create_helpline_intake','report',r.id,{report_code:code,consent_to_contact:consent});
  return res.status(201).json({ok:true,report:{id:r.id,report_code:code,status:assigned?'assigned':'received'},assignment:assigned?assigned.department_name:null,contact_stored:consent});
 }catch(e){return res.status(500).json({ok:false,error:'Could not save helpline intake.',detail:String(e.message||e)});}
}