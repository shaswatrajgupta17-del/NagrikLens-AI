import { db } from 'hatchable';
import { requireStaff, audit, notifyUser } from 'lib/civic.js';
import { jaccardText } from 'lib/round2.js';
export const access='user';
export const methods=['POST'];
function distanceKm(a,b){
 const rad=x=>x*Math.PI/180,lat1=rad(Number(a.latitude)),lat2=rad(Number(b.latitude)),dlat=lat2-lat1,dlng=rad(Number(b.longitude)-Number(a.longitude));
 const h=Math.sin(dlat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dlng/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res,['municipal_admin','department_head','ward_officer','supervisor']);if(!ctx)return;
  const {user,roles}=ctx,b=req.body||{},key=String(b.group_key||'').trim(),note=String(b.note||'').trim().slice(0,500),action=String(b.action||'review');
  if(!/^[0-9]+(?:-[0-9]+){1,20}$/.test(key))return res.status(400).json({ok:false,error:'Invalid duplicate group key.'});
  const ids=[...new Set(key.split('-').map(Number))];
  const {rows}=await db.query('SELECT id,ward_id,category,description,latitude,longitude,created_at,status,report_code,user_id,merged_into_report_id FROM reports WHERE id=ANY($1::bigint[])',[ids]);
  if(rows.length!==ids.length)return res.status(404).json({ok:false,error:'One or more reports in this duplicate group no longer exist.'});
  if(!roles.some(r=>r.role==='municipal_admin')&&rows.some(x=>!roles.some(r=>Number(r.ward_id)===Number(x.ward_id))))return res.status(403).json({ok:false,error:'Duplicate group includes a request outside your assigned ward.'});
  if(action==='dismiss'||action==='review'){
   const status=action==='dismiss'?'dismissed':'reviewed';
   await db.query('INSERT INTO duplicate_group_reviews(group_key,status,note) VALUES($1,$2,$3) ON CONFLICT(group_key) DO UPDATE SET status=EXCLUDED.status,note=EXCLUDED.note,reviewed_at=now()',[key,status,note]);
   await audit(user.id,action==='dismiss'?'dismiss_duplicate_group':'review_duplicate_group','duplicate_group',key,{report_ids:ids});
   return res.json({ok:true,group_key:key,status});
  }
  if(action!=='merge')return res.status(400).json({ok:false,error:'Choose review, dismiss or merge.'});
  const primaryId=Number(b.primary_report_id),primary=rows.find(x=>Number(x.id)===primaryId);
  if(!primary||primary.status==='duplicate'||primary.merged_into_report_id)return res.status(400).json({ok:false,error:'Choose an active report in this group as the primary request.'});
  if(rows.some(x=>x.category!==primary.category))return res.status(409).json({ok:false,error:'Reports in this group have different categories and cannot be merged.'});
  const referenceTime=new Date(primary.created_at).getTime();
  for(const r of rows){
   if(Math.abs(new Date(r.created_at).getTime()-referenceTime)>7*86400000)return res.status(409).json({ok:false,error:'Reports are outside the permitted seven-day duplicate window.'});
   if(distanceKm(primary,r)>0.25)return res.status(409).json({ok:false,error:'Reports are more than 250 metres apart and cannot be merged.'});
   if(r.id!==primary.id&&jaccardText(primary.description,r.description)<0.25)return res.status(409).json({ok:false,error:'Description similarity is insufficient for a safe merge.'});
  }
  const reason=note||'Merged as duplicate of '+primary.report_code+' after authorised human review.';
  for(const r of rows){
   if(r.id===primaryId)continue;
   if(r.merged_into_report_id&&Number(r.merged_into_report_id)!==primaryId)return res.status(409).json({ok:false,error:'A report is already linked to a different primary request.'});
   await db.query("UPDATE reports SET status='duplicate',merged_into_report_id=$1,duplicate_reason=$2,updated_at=now() WHERE id=$3",[primaryId,reason,r.id]);
   await db.query('INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,TRUE,$5,$6)',[r.id,r.status,'duplicate',reason,user.id,'staff']);
   if(r.user_id)await notifyUser(r.user_id,'Your report was linked to a related request',r.report_code+' was linked to primary request '+primary.report_code+'. Your original report remains in the record.','duplicate','/platform.html#my-requests');
  }
  await db.query('INSERT INTO duplicate_group_reviews(group_key,status,note) VALUES($1,$2,$3) ON CONFLICT(group_key) DO UPDATE SET status=EXCLUDED.status,note=EXCLUDED.note,reviewed_at=now()',[key,'merged',reason]);
  await audit(user.id,'merge_duplicate_group','duplicate_group',key,{primary_report_id:primaryId,merged_report_ids:ids.filter(x=>x!==primaryId)});
  return res.json({ok:true,group_key:key,status:'merged',primary_report_id:primaryId,merged_report_ids:ids.filter(x=>x!==primaryId),message:'Original reports were retained and linked to the primary request.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not process duplicate group.',detail:String(e.message||e)});}
}