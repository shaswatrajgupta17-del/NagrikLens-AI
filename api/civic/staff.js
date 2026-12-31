import { db } from 'hatchable';
import { requireStaff, canSeeReport, audit, notifyUser } from 'lib/civic.js';
export const access='user';
export const methods=['GET','POST'];
const statusList=['received','under_review','acknowledged','assigned','in_progress','waiting_external','resolved','closed','reopened','rejected','duplicate'];
export default async function(req,res){
  try{
    const ctx=await requireStaff(req,res);if(!ctx)return;
    const {user,roles}=ctx,admin=roles.some(r=>r.role==='municipal_admin');
    const deptIds=[...new Set(roles.map(r=>r.department_id).filter(Boolean).map(Number))];
    const wardIds=[...new Set(roles.map(r=>r.ward_id).filter(Boolean).map(Number))];
    if(req.method==='GET'){
      const requestedId=Number(req.query?.report_id);
      if(Number.isInteger(requestedId)&&requestedId>0){
        const {rows:detail}=await db.query(
          `SELECT r.id,r.report_code,r.title,r.category,r.subcategory,r.description,r.address,r.landmark,r.latitude,r.longitude,r.status,r.priority,r.priority_reason,r.severity,r.created_at,r.updated_at,r.ward_id,
                  w.name AS ward_name,n.name AS neighbourhood_name,a.department_id,a.assigned_user_id,d.name AS department_name
             FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
             LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1)a ON TRUE
             LEFT JOIN departments d ON d.id=a.department_id WHERE r.id=$1`,[requestedId]);
        if(!detail.length)return res.status(404).json({ok:false,error:'Request not found.'});
        if(!canSeeReport(roles,detail[0]))return res.status(403).json({ok:false,error:'This request is outside your assigned scope.'});
        const [history,notes,assignments,intakes]=await Promise.all([
          db.query('SELECT * FROM request_status_history WHERE report_id=$1 ORDER BY created_at ASC',[requestedId]),
          db.query('SELECT id,user_id,comment,created_at FROM internal_comments WHERE report_id=$1 ORDER BY created_at DESC LIMIT 100',[requestedId]),
          db.query('SELECT a.id,a.department_id,d.name AS department_name,a.assigned_user_id,a.reason,a.active,a.created_at FROM request_assignments a LEFT JOIN departments d ON d.id=a.department_id WHERE a.report_id=$1 ORDER BY a.created_at DESC',[requestedId]),
          db.query('SELECT id,caller_name,caller_phone,consent_to_contact,call_timestamp,operator_note,created_at FROM call_center_intakes WHERE report_id=$1 ORDER BY created_at DESC LIMIT 20',[requestedId])
        ]);
        return res.json({ok:true,request:detail[0],history:history.rows,internal_comments:notes.rows,assignments:assignments.rows,helpline_intakes:intakes.rows});
      }
      const params=[admin,wardIds,deptIds,user.id];
      const {rows}=await db.query(
        `SELECT r.id,r.report_code,r.title,r.category,r.subcategory,r.description,r.address,r.landmark,r.latitude,r.longitude,r.status,r.priority,r.priority_reason,r.severity,r.created_at,r.updated_at,r.user_id,r.ward_id,
                w.name AS ward_name,n.name AS neighbourhood_name,
                a.department_id,d.name AS department_name,a.assigned_user_id,
                (SELECT p.resolution_minutes FROM sla_policies p WHERE p.active=TRUE AND (p.category IS NULL OR p.category=r.category) ORDER BY (p.category IS NOT NULL) DESC LIMIT 1) AS resolution_minutes
           FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
           LEFT JOIN LATERAL (SELECT department_id,assigned_user_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1) a ON TRUE
           LEFT JOIN departments d ON d.id=a.department_id
          WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR a.department_id=ANY($3::bigint[]) OR a.assigned_user_id=$4)
          ORDER BY CASE WHEN r.status IN ('reopened','received','under_review') THEN 0 ELSE 1 END,r.created_at DESC LIMIT 500`,params
      );
      const counts=await db.query(
        `SELECT count(*)::int AS total,
          count(*) FILTER(WHERE r.status IN ('received','under_review','reopened'))::int AS awaiting_review,
          count(*) FILTER(WHERE r.status IN ('assigned','acknowledged'))::int AS assigned,
          count(*) FILTER(WHERE r.status='in_progress')::int AS in_progress,
          count(*) FILTER(WHERE r.status='resolved')::int AS resolved
         FROM reports r LEFT JOIN LATERAL (SELECT department_id,assigned_user_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1) a ON TRUE
         WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR a.department_id=ANY($3::bigint[]) OR a.assigned_user_id=$4)`,
        params
      );
      const {rows:departments}=await db.query('SELECT id,code,name,verification_status FROM departments WHERE active=TRUE ORDER BY name');
      return res.json({ok:true,roles,reports:rows,metrics:counts.rows[0],departments,scope:{all:admin,ward_ids:wardIds,department_ids:deptIds}});
    }
    const b=req.body||{},reportId=Number(b.report_id);
    if(!Number.isInteger(reportId)||reportId<=0)return res.status(400).json({ok:false,error:'A valid request ID is required.'});
    const {rows:rr}=await db.query(
      `SELECT r.*,a.department_id FROM reports r
       LEFT JOIN LATERAL (SELECT department_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1) a ON TRUE
       WHERE r.id=$1`,[reportId]);
    if(!rr.length)return res.status(404).json({ok:false,error:'Request not found.'});
    const report=rr[0];if(!canSeeReport(roles,report))return res.status(403).json({ok:false,error:'This request is outside your assigned ward or department.'});
    const action=String(b.action||'');
    if(action==='assign'){
      if(!roles.some(r=>['municipal_admin','department_head','ward_officer','supervisor'].includes(r.role)))return res.status(403).json({ok:false,error:'Your role cannot assign requests.'});
      const departmentId=b.department_id?Number(b.department_id):null,assignee=b.assigned_user_id?String(b.assigned_user_id):null;
      if(departmentId&&!Number.isInteger(departmentId))return res.status(400).json({ok:false,error:'Invalid department.'});
      if(!admin&&departmentId&&!deptIds.includes(departmentId))return res.status(403).json({ok:false,error:'You cannot assign requests to this department.'});
      if(assignee){
        const {rows:eligible}=await db.query(`SELECT sr.user_id FROM staff_roles sr
          JOIN staff_profiles sp ON sp.user_id=sr.user_id
          WHERE sr.user_id=$1 AND sr.active=TRUE AND sp.active=TRUE
            AND sr.role IN ('field_worker','supervisor','ward_officer','department_head')
            AND ($2::bigint IS NULL OR sr.department_id=$2)
          LIMIT 1`,[assignee,departmentId]);
        if(!eligible.length)return res.status(400).json({ok:false,error:'Choose an active operational staff member in the selected department.'});
      }
      await db.query('UPDATE request_assignments SET active=FALSE WHERE report_id=$1 AND active=TRUE',[reportId]);
      await db.query('INSERT INTO request_assignments(report_id,department_id,assigned_user_id,assigned_by,reason,active) VALUES($1,$2,$3,$4,$5,TRUE)',[reportId,departmentId,assignee,user.id,String(b.reason||'Assigned by authorised staff').slice(0,300)]);
      const old=report.status;await db.query("UPDATE reports SET status='assigned',updated_at=now() WHERE id=$1",[reportId]);
      await db.query('INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,TRUE,$5,$6)',[reportId,old,'assigned',String(b.reason||'Request assigned to responsible team.'),user.id,roles[0].role]);
      if(report.user_id)await notifyUser(report.user_id,'Your request has been assigned','Your report '+report.report_code+' has been assigned to the responsible team.','assignment','/platform.html#my-requests');
      await audit(user.id,'assign_request','report',reportId,{department_id:departmentId,assigned_user_id:assignee});
      return res.json({ok:true,message:'Request assigned.',report_id:reportId});
    }
    if(action==='priority'){
      if(!roles.some(r=>['municipal_admin','department_head','ward_officer','supervisor'].includes(r.role)))return res.status(403).json({ok:false,error:'Your role cannot change request priority.'});
      const priority=String(b.priority||'').toLowerCase(),reason=String(b.reason||'').trim().slice(0,500);
      if(!['critical','high','medium','low'].includes(priority)||reason.length<5)return res.status(400).json({ok:false,error:'Choose a priority and explain the reason.'});
      await db.query('UPDATE reports SET priority=$1,priority_reason=$2,updated_at=now() WHERE id=$3',[priority,reason,reportId]);
      await audit(user.id,'change_request_priority','report',reportId,{priority,reason});
      return res.json({ok:true,priority,reason});
    }
    if(action==='status'){
      const next=String(b.status||'').toLowerCase(),note=String(b.note||'').trim().slice(0,500),publicUpdate=b.public_update!==false;
      if(!statusList.includes(next))return res.status(400).json({ok:false,error:'Unsupported status transition.'});
      if(!note)return res.status(400).json({ok:false,error:'Add a note explaining the status update.'});
      const allowed={received:['under_review','acknowledged','assigned','rejected','duplicate'],under_review:['acknowledged','assigned','rejected','duplicate'],acknowledged:['assigned','in_progress','waiting_external'],assigned:['in_progress','waiting_external','under_review'],in_progress:['waiting_external','assigned'],waiting_external:['in_progress','assigned'],resolved:['closed','reopened'],closed:['reopened'],reopened:['under_review','acknowledged','assigned'],rejected:[],duplicate:[]};
      const old=report.status;
      if(!((allowed[old]||[]).includes(next)||old===next))return res.status(409).json({ok:false,error:'This status transition is not allowed from '+old+'.'});
      if(['resolved','closed','rejected','duplicate'].includes(next)&&!roles.some(r=>['municipal_admin','department_head','ward_officer','supervisor'].includes(r.role)))return res.status(403).json({ok:false,error:'Only an authorised supervisor can use this status.'});
      if(next==='resolved'){
       const {rows:verified}=await db.query("SELECT id FROM work_orders WHERE report_id=$1 AND status='verified' LIMIT 1",[reportId]);
       if(!verified.length)return res.status(409).json({ok:false,error:'Resolve this request through a completed work order with after-work evidence and supervisor verification.'});
      }
      await db.query('UPDATE reports SET status=$1,updated_at=now() WHERE id=$2',[next,reportId]);
      await db.query('INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,$5,$6,$7)',[reportId,old,next,note,publicUpdate,user.id,roles[0].role]);
      if(report.user_id&&publicUpdate)await notifyUser(report.user_id,'Request status updated',report.report_code+': '+next.replace(/_/g,' ')+'. '+note,'status','/platform.html#my-requests');
      await audit(user.id,'change_request_status','report',reportId,{from:old,to:next,public_update:publicUpdate});
      return res.json({ok:true,status:next});
    }
    if(action==='comment'){
      const comment=String(b.comment||'').trim();if(comment.length<3||comment.length>2000)return res.status(400).json({ok:false,error:'Internal note must be 3–2,000 characters.'});
      const {rows}=await db.query('INSERT INTO internal_comments(report_id,user_id,comment) VALUES($1,$2,$3) RETURNING id,comment,created_at',[reportId,user.id,comment]);
      await audit(user.id,'add_internal_comment','report',reportId,{comment_id:rows[0].id});
      return res.status(201).json({ok:true,comment:rows[0]});
    }
    return res.status(400).json({ok:false,error:'Unsupported staff action.'});
  }catch(e){return res.status(500).json({ok:false,error:'Could not process staff request.',detail:String(e.message||e)});}
}