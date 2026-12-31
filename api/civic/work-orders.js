import { db, storage } from 'hatchable';
import { requireStaff, canSeeReport, audit, notifyUser, matchesImageMagic } from 'lib/civic.js';
export const access='user';
export const methods=['GET','POST','PATCH'];
const states=['draft','approved','assigned','accepted','declined','in_progress','on_hold','completed','verified','cancelled'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res);if(!ctx)return;
  const {user,roles}=ctx,admin=roles.some(r=>r.role==='municipal_admin');
  const deptIds=[...new Set(roles.map(r=>r.department_id).filter(Boolean).map(Number))],wardIds=[...new Set(roles.map(r=>r.ward_id).filter(Boolean).map(Number))];
  if(req.method==='GET'){
   const {rows}=await db.query(
    `SELECT wo.*,r.report_code,r.title AS request_title,r.category,r.ward_id,w.name AS ward_name,n.name AS neighbourhood_name,d.name AS department_name,
        (SELECT count(*)::int FROM work_order_evidence e WHERE e.work_order_id=wo.id) AS evidence_count,
        (SELECT count(*)::int FROM work_order_evidence e WHERE e.work_order_id=wo.id AND e.evidence_type='after') AS after_evidence_count
       FROM work_orders wo JOIN reports r ON r.id=wo.report_id JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
       LEFT JOIN departments d ON d.id=wo.department_id
      WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR wo.department_id=ANY($3::bigint[]) OR wo.assigned_user_id=$4)
      ORDER BY wo.created_at DESC LIMIT 300`,[admin,wardIds,deptIds,user.id]);
   return res.json({ok:true,work_orders:rows});
  }
  if(req.method==='POST'){
   if(!roles.some(r=>['municipal_admin','department_head','ward_officer','supervisor'].includes(r.role)))return res.status(403).json({ok:false,error:'Your role cannot create work orders.'});
   const b=req.body||{},reportId=Number(b.report_id),title=String(b.title||'').trim().slice(0,160),description=String(b.description||'').trim().slice(0,2000);
   if(!Number.isInteger(reportId)||reportId<=0||title.length<3)return res.status(400).json({ok:false,error:'Select a request and enter a work-order title.'});
   const {rows:rr}=await db.query('SELECT r.*,a.department_id FROM reports r LEFT JOIN LATERAL (SELECT department_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1) a ON TRUE WHERE r.id=$1',[reportId]);
   if(!rr.length)return res.status(404).json({ok:false,error:'Linked request not found.'});
   if(!canSeeReport(roles,rr[0]))return res.status(403).json({ok:false,error:'Request is outside your operational scope.'});
   const dept=b.department_id?Number(b.department_id):rr[0].department_id;
   if(dept&&!admin&&!deptIds.includes(dept))return res.status(403).json({ok:false,error:'You cannot create a work order for this department.'});
   const priority=['critical','high','medium','low'].includes(String(b.priority))?String(b.priority):'medium';
   const target=b.target_date?new Date(b.target_date):null;if(target&&(!Number.isFinite(target.getTime())||target.getTime()<Date.now()))return res.status(400).json({ok:false,error:'Target date must be a valid future date.'});
   const assigned=b.assigned_user_id?String(b.assigned_user_id):null;
   const supervisor=b.supervisor_user_id?String(b.supervisor_user_id):null;
   if(assigned){
    const {rows:eligibleWorker}=await db.query(`SELECT sr.user_id FROM staff_roles sr
      JOIN staff_profiles sp ON sp.user_id=sr.user_id
      WHERE sr.user_id=$1 AND sr.active=TRUE AND sp.active=TRUE AND sp.availability<>'unavailable'
        AND sr.role='field_worker' AND ($2::bigint IS NULL OR sr.department_id=$2) LIMIT 1`,[assigned,dept||null]);
    if(!eligibleWorker.length)return res.status(400).json({ok:false,error:'Choose an available field worker in the selected department.'});
   }
   if(supervisor&&!dept)return res.status(400).json({ok:false,error:'Select a responsible department before assigning a supervisor.'});
   const teamName=String(b.team_name||'').trim().slice(0,120);
   const resourceRequirements=String(b.resource_requirements||'').trim().slice(0,1000);
   if(supervisor){
    const {rows:eligibleSupervisor}=await db.query(`SELECT sr.user_id FROM staff_roles sr
      JOIN staff_profiles sp ON sp.user_id=sr.user_id
      WHERE sr.user_id=$1 AND sr.active=TRUE AND sp.active=TRUE
        AND sr.role IN ('supervisor','department_head','municipal_admin')
        AND ($2::bigint IS NULL OR sr.department_id=$2) LIMIT 1`,[supervisor,dept||null]);
    if(!eligibleSupervisor.length)return res.status(400).json({ok:false,error:'Choose an active supervisor authorised for this department.'});
   }
   const code='WO-'+Date.now().toString(36).toUpperCase()+'-'+Math.random().toString(36).slice(2,6).toUpperCase();
   const {rows}=await db.query(
    `INSERT INTO work_orders(work_order_code,report_id,title,description,department_id,assigned_user_id,supervisor_user_id,status,priority,target_date,materials,created_by,updated_by,team_name,assigned_team_label,resource_requirements)
     VALUES($1,$2,$3,$4,$5,$6,$7,'draft',$8,$9,$10::jsonb,$11,$11,$12,$12,$13) RETURNING *`,
    [code,reportId,title,description,dept,assigned,supervisor,priority,target?target.toISOString():null,JSON.stringify(Array.isArray(b.materials)?b.materials.slice(0,30):[]),user.id,teamName,resourceRequirements]
   );
   await db.query('INSERT INTO work_order_updates(work_order_id,user_id,status,progress,note) VALUES($1,$2,$3,0,$4)',[rows[0].id,user.id,'draft','Work order created.']);
   await audit(user.id,'create_work_order','work_order',rows[0].id,{report_id:reportId,code});
   return res.status(201).json({ok:true,work_order:rows[0]});
  }
  const b=req.body||{},id=Number(b.id);if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'A valid work order is required.'});
  const {rows:found}=await db.query('SELECT wo.*,r.ward_id,r.user_id AS report_owner FROM work_orders wo JOIN reports r ON r.id=wo.report_id WHERE wo.id=$1',[id]);
  if(!found.length)return res.status(404).json({ok:false,error:'Work order not found.'});
  const wo=found[0];if(!admin&&!deptIds.includes(Number(wo.department_id))&&!wardIds.includes(Number(wo.ward_id))&&wo.assigned_user_id!==user.id)return res.status(403).json({ok:false,error:'Work order is outside your assigned scope.'});
  if(b.action==='evidence'){
   const data=String(b.data||''),comma=data.indexOf(','),header=comma>0?data.slice(0,comma):'';
   const mime=header.startsWith('data:')?header.slice(5).split(';')[0]:'';
   if(!['image/jpeg','image/png','image/webp'].includes(mime)||!header.endsWith(';base64'))return res.status(400).json({ok:false,error:'Evidence must be a JPG, PNG or WebP image.'});
   const bytes=Buffer.from(data.slice(comma+1),'base64');if(!matchesImageMagic(bytes,mime))return res.status(415).json({ok:false,error:'The evidence file does not match its declared image format.'});if(!bytes.length||bytes.length>8*1024*1024)return res.status(413).json({ok:false,error:'Evidence image must be under 8 MB.'});
   const type=['before','during','after','other'].includes(String(b.evidence_type))?String(b.evidence_type):'other';
   const ext=mime==='image/jpeg'?'jpg':mime.split('/')[1],key='work-orders/'+id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,10)+'.'+ext;
   await storage.put(key,bytes,mime);
   const {rows:evidence}=await db.query('INSERT INTO work_order_evidence(work_order_id,user_id,evidence_type,storage_key,mime_type,size_bytes,caption) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,evidence_type,mime_type,size_bytes,caption,created_at',[id,user.id,type,key,mime,bytes.length,String(b.caption||'').slice(0,300)]);
   await audit(user.id,'upload_work_order_evidence','work_order',id,{evidence_id:evidence[0].id,evidence_type:type});
   return res.status(201).json({ok:true,evidence:evidence[0]});
  }
  const status=String(b.status||wo.status);if(!states.includes(status))return res.status(400).json({ok:false,error:'Invalid work-order status.'});
  const transitions={draft:['approved','cancelled'],approved:['assigned','cancelled'],assigned:['accepted','declined','cancelled'],declined:['assigned','cancelled'],accepted:['in_progress','on_hold','cancelled'],in_progress:['on_hold','completed','cancelled'],on_hold:['in_progress','cancelled'],completed:['verified'],verified:[],cancelled:[]};
  if(status!==wo.status&&!(transitions[wo.status]||[]).includes(status))return res.status(409).json({ok:false,error:'This work-order transition is not allowed from '+wo.status+'.'});
  const managerial=roles.some(r=>['municipal_admin','department_head','ward_officer','supervisor'].includes(r.role));
  if(['approved','assigned','verified','cancelled'].includes(status)&&!managerial)return res.status(403).json({ok:false,error:'Only an authorised supervisor can approve, assign, verify or cancel a work order.'});
  if(roles.some(r=>r.role==='field_worker')&&!managerial&&wo.assigned_user_id!==user.id)return res.status(403).json({ok:false,error:'Field workers can update only work orders assigned to their account.'});
  const progress=b.progress===undefined?Number(wo.progress):Number(b.progress);if(!Number.isInteger(progress)||progress<0||progress>100)return res.status(400).json({ok:false,error:'Progress must be between 0 and 100.'});
  if(status==='completed'&&progress!==100)return res.status(409).json({ok:false,error:'Set progress to 100% before marking the work complete.'});
  let assignedUser=wo.assigned_user_id;
  if(status==='assigned'){
    if(b.assigned_user_id)assignedUser=String(b.assigned_user_id);
    if(!assignedUser)return res.status(400).json({ok:false,error:'Select an active field worker before assigning this work order.'});
    const {rows:eligible}=await db.query("SELECT user_id FROM staff_roles WHERE user_id=$1 AND active=TRUE AND role='field_worker' AND ($2::bigint IS NULL OR department_id=$2) LIMIT 1",[assignedUser,wo.department_id]);
    if(!eligible.length)return res.status(400).json({ok:false,error:'The selected account is not an active field worker in this department.'});
  }
  if(status==='accepted'&&assignedUser!==user.id)return res.status(403).json({ok:false,error:'Only the assigned field worker can accept this work order.'});
  if(status==='declined'&&assignedUser!==user.id)return res.status(403).json({ok:false,error:'Only the assigned field worker can decline this work order.'});
  if(status==='verified'){
    const {rows:after}=await db.query("SELECT id FROM work_order_evidence WHERE work_order_id=$1 AND evidence_type='after' LIMIT 1",[id]);
    if(wo.status!=='completed'||!after.length)return res.status(409).json({ok:false,error:'A completed work order must have after-work evidence before supervisor verification.'});
  }
  const note=String(b.note||'').trim().slice(0,1000);
  if(status==='declined'&&note.length<8)return res.status(400).json({ok:false,error:'Explain why you cannot accept this assignment (at least 8 characters).'});
  const {rows}=await db.query(`UPDATE work_orders SET status=$1,progress=$2,assigned_user_id=$3,updated_by=$4,updated_at=now(),started_at=CASE WHEN $1='in_progress' AND started_at IS NULL THEN now() ELSE started_at END,completed_at=CASE WHEN $1='completed' THEN now() ELSE completed_at END,completion_notes=CASE WHEN $1='completed' THEN $6 ELSE completion_notes END WHERE id=$5 RETURNING *`,[status,progress,assignedUser,user.id,id,note]);
  await db.query('INSERT INTO work_order_updates(work_order_id,user_id,status,progress,note) VALUES($1,$2,$3,$4,$5)',[id,user.id,status,progress,note]);
  if(status==='verified'){
   const {rows:linked}=await db.query('SELECT status,user_id,report_code FROM reports WHERE id=$1',[wo.report_id]);
   if(linked.length){
    await db.query("UPDATE reports SET status='resolved',updated_at=now() WHERE id=$1",[wo.report_id]);
    await db.query('INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,TRUE,$5,$6)',[wo.report_id,linked[0].status,'resolved','Work order '+wo.work_order_code+' verified by authorised staff.',user.id,'staff']);
    if(linked[0].user_id)await notifyUser(linked[0].user_id,'Your request was resolved',linked[0].report_code+' has been marked resolved after work-order verification.','resolved','/platform.html#my-requests');
   }
  }
  if(status==='declined'&&wo.supervisor_user_id)await notifyUser(wo.supervisor_user_id,'A field assignment was declined',wo.work_order_code+' was declined. '+note,'work_order','/platform.html#work-orders');
  if(status==='declined'&&wo.created_by&&wo.created_by!==user.id)await notifyUser(wo.created_by,'A field assignment was declined',wo.work_order_code+' was declined. '+note,'work_order','/platform.html#work-orders');
  await audit(user.id,'update_work_order','work_order',id,{status,progress,note});
  return res.json({ok:true,work_order:rows[0]});
 }catch(e){return res.status(500).json({ok:false,error:'Could not process work order.',detail:String(e.message||e)});}
}