import { db, auth, email } from 'hatchable';

export function matchesImageMagic(buffer,mime) {
  if (!buffer || buffer.length < 12) return false;
  if (mime === 'image/jpeg') return buffer[0]===0xff && buffer[1]===0xd8 && buffer[2]===0xff;
  if (mime === 'image/png') return buffer.length>=8 && buffer[0]===0x89 && buffer[1]===0x50 && buffer[2]===0x4e && buffer[3]===0x47 && buffer[4]===0x0d && buffer[5]===0x0a && buffer[6]===0x1a && buffer[7]===0x0a;
  if (mime === 'image/webp') return buffer.toString('ascii',0,4)==='RIFF' && buffer.toString('ascii',8,12)==='WEBP';
  return false;
}

export function matchesVideoMagic(buffer,mime) {
  if (!buffer || buffer.length < 12) return false;
  if (mime === 'video/mp4') return buffer.toString('ascii',4,8)==='ftyp';
  if (mime === 'video/webm') return buffer[0]===0x1a && buffer[1]===0x45 && buffer[2]===0xdf && buffer[3]===0xa3;
  return false;
}

export async function getUser(req) {
  return await auth.getUser(req);
}

export async function requireUser(req,res) {
  const user = await getUser(req);
  if (!user) { res.status(401).json({ok:false,error:'Sign in to continue.'}); return null; }
  return user;
}

export async function staffContext(userId) {
  const {rows} = await db.query(
    `SELECT sr.id AS role_id,sr.role,sr.department_id,sr.ward_id,
            COALESCE(NULLIF(sp.display_name,''),NULLIF(sp.full_name,'')) AS full_name,sp.designation,sp.active AS profile_active,
            d.name AS department_name
       FROM staff_roles sr
       LEFT JOIN staff_profiles sp ON sp.user_id=sr.user_id
       LEFT JOIN departments d ON d.id=sr.department_id
      WHERE sr.user_id=$1 AND sr.active=TRUE
      ORDER BY sr.created_at DESC`, [userId]
  );
  return rows;
}

export async function requireStaff(req,res,allowedRoles=[]) {
  const user = await requireUser(req,res);
  if (!user) return null;
  const roles = await staffContext(user.id);
  const active = roles.filter(r=>r.profile_active===true);
  if (!active.length || (allowedRoles.length && !active.some(r=>allowedRoles.includes(r.role)))) {
    res.status(403).json({ok:false,error:'This area is for authorised municipal staff only.'});
    return null;
  }
  return {user,roles:active};
}

export async function audit(userId,action,entityType,entityId,details={}) {
  await db.query(
    'INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id,details) VALUES($1,$2,$3,$4,$5::jsonb)',
    [userId||null,action,entityType,String(entityId??''),JSON.stringify(details)]
  );
}

export async function notifyUser(userId,title,body,kind='update',href=null) {
  if (!userId) return;
  const safeTitle=String(title).slice(0,120),safeBody=String(body||'').slice(0,500);
  await db.query(
    'INSERT INTO notifications(user_id,title,body,kind,href) VALUES($1,$2,$3,$4,$5)',
    [userId,safeTitle,safeBody,kind,href]
  );
  try {
    const {rows}=await db.query(
      'SELECT u.email,p.email_notifications FROM users u JOIN app_profiles p ON p.user_id=u.id WHERE u.id=$1 LIMIT 1',[userId]
    );
    if(rows[0]?.email && rows[0].email_notifications===true) {
      const plain=safeTitle+'\n\n'+safeBody+(href?'\n\nOpen NagrikLens: https://nagriklens-ai.hatchable.site'+href:'');
      const escaped=safeBody.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
      await email.send({to:rows[0].email,subject:'NagrikLens · '+safeTitle,text:plain,html:'<p>'+escaped+'</p>'+(href?'<p><a href="https://nagriklens-ai.hatchable.site'+href+'">Open NagrikLens</a></p>':'')});
    }
  } catch(e) { console.warn('Optional email notification was not delivered:',String(e.message||e)); }
}

export function canSeeReport(roles,report) {
  return roles.some(r =>
    r.role==='municipal_admin' ||
    (r.department_id && Number(r.department_id)===Number(report.department_id)) ||
    (r.ward_id && Number(r.ward_id)===Number(report.ward_id))
  );
}

export async function routeReport(report,actor='system') {
 const category=String(report.category||''),subcategory=String(report.subcategory||''),wardId=Number(report.ward_id),severity=Number(report.severity)||3;
 const {rows}=await db.query(
  `SELECT ar.*,d.name AS department_name,d.active AS department_active
   FROM assignment_rules ar JOIN departments d ON d.id=ar.department_id
   WHERE ar.enabled=TRUE AND d.active=TRUE
     AND (ar.category IS NULL OR ar.category=$1)
     AND (ar.subcategory IS NULL OR ar.subcategory=$2)
     AND (ar.ward_id IS NULL OR ar.ward_id=$3)
     AND (ar.severity_min IS NULL OR ar.severity_min<=$4)
     AND (ar.severity_max IS NULL OR ar.severity_max>=$4)
     AND (ar.day_of_week IS NULL OR ar.day_of_week=EXTRACT(DOW FROM now())::int)
     AND (ar.start_time IS NULL OR ar.start_time<=LOCALTIME)
     AND (ar.end_time IS NULL OR ar.end_time>=LOCALTIME)
   ORDER BY ar.priority ASC,ar.id ASC LIMIT 20`,
  [category,subcategory,wardId,severity]
 );
 let selected=null;
 for(const rule of rows){
  if(rule.assignee_user_id){
   const {rows:worker}=await db.query(
    `SELECT sr.user_id FROM staff_roles sr JOIN staff_profiles sp ON sp.user_id=sr.user_id
     WHERE sr.user_id=$1 AND sr.active=TRUE AND sr.department_id=$2
       AND sr.role='field_worker' AND sp.active=TRUE AND sp.availability<>'unavailable' LIMIT 1`,
    [rule.assignee_user_id,rule.department_id]
   );
   if(!worker.length)continue;
  }
  selected=rule;break;
 }
 if(!selected)return null;
 const assigned=selected.assignee_user_id||null;
 await db.query('UPDATE request_assignments SET active=FALSE WHERE report_id=$1 AND active=TRUE',[report.id]);
 const {rows:assignment}=await db.query(
  `INSERT INTO request_assignments(report_id,department_id,assigned_user_id,assigned_by,reason,active)
   VALUES($1,$2,$3,$4,$5,TRUE) RETURNING id`,
  [report.id,selected.department_id,assigned,actor==='system'?null:actor,'Automatic routing rule: '+selected.name]
 );
 await db.query("UPDATE reports SET status='assigned',updated_at=now() WHERE id=$1 AND status='received'",[report.id]);
 await db.query(
  'INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,TRUE,$5,$6)',
  [report.id,report.status||'received','assigned','Automatically routed to '+selected.department_name+'.',actor==='system'?null:actor,actor==='system'?'system':'staff']
 );
 if(report.user_id)await notifyUser(report.user_id,'Your request has been routed',report.report_code+' was sent to '+selected.department_name+'.','assigned','/platform.html#my-requests');
 if(assigned)await notifyUser(assigned,'A civic request was assigned to you',report.report_code+' · '+category+' · '+selected.department_name,'assignment','/platform.html#operations');
 await audit(actor==='system'?null:actor,'automatic_request_routing','report',report.id,{assignment_id:assignment[0].id,department_id:selected.department_id,assigned_user_id:assigned,rule_id:selected.id});
 return {assignment_id:assignment[0].id,department_id:selected.department_id,department_name:selected.department_name,assigned_user_id:assigned,rule_name:selected.name};
}