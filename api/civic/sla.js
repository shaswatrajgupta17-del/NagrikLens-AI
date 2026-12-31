import { db } from 'hatchable';
import { requireStaff } from 'lib/civic.js';
import { scanSlaAndEscalate } from 'lib/civic-sla.js';
import { audit } from 'lib/civic.js';
export const access='user';
export const methods=['GET','POST'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res);if(!ctx)return;
  const {user,roles}=ctx,admin=roles.some(r=>r.role==='municipal_admin'),wardIds=roles.map(r=>r.ward_id).filter(Boolean).map(Number),departmentIds=roles.map(r=>r.department_id).filter(Boolean).map(Number);
  if(req.method==='GET'){
   const [policies,rules,rows]=await Promise.all([
    db.query('SELECT * FROM sla_policies ORDER BY active DESC,name'),
    db.query('SELECT id,name,category,priority,after_minutes,escalation_level,target_role,notify_resident,enabled FROM escalation_rules ORDER BY escalation_level,after_minutes'),
    db.query(`SELECT r.id,r.report_code,r.category,r.priority,r.status,r.created_at,r.ward_id,w.name AS ward_name,
      p.name AS policy_name,p.acknowledgement_minutes,p.resolution_minutes,
      r.created_at+p.acknowledgement_minutes*INTERVAL '1 minute' AS acknowledgement_due,
      r.created_at+p.resolution_minutes*INTERVAL '1 minute' AS resolution_due,
      ack.acknowledged_at,res.resolved_at,
      CASE WHEN p.id IS NULL THEN 'not_configured'
           WHEN ack.acknowledged_at IS NOT NULL AND ack.acknowledged_at<=r.created_at+p.acknowledgement_minutes*INTERVAL '1 minute' THEN 'met'
           WHEN (ack.acknowledged_at IS NOT NULL AND ack.acknowledged_at>r.created_at+p.acknowledgement_minutes*INTERVAL '1 minute')
             OR (ack.acknowledged_at IS NULL AND now()>r.created_at+p.acknowledgement_minutes*INTERVAL '1 minute') THEN 'overdue'
           ELSE 'within_target' END AS acknowledgement_state,
      CASE WHEN p.id IS NULL THEN 'not_configured'
           WHEN res.resolved_at IS NOT NULL AND res.resolved_at<=r.created_at+p.resolution_minutes*INTERVAL '1 minute' THEN 'met'
           WHEN (res.resolved_at IS NOT NULL AND res.resolved_at>r.created_at+p.resolution_minutes*INTERVAL '1 minute')
             OR (res.resolved_at IS NULL AND now()>r.created_at+p.resolution_minutes*INTERVAL '1 minute') THEN 'overdue'
           ELSE 'within_target' END AS resolution_state
      FROM reports r JOIN wards w ON w.id=r.ward_id
      LEFT JOIN LATERAL(SELECT * FROM sla_policies x WHERE x.active=TRUE AND (x.category IS NULL OR x.category=r.category) ORDER BY (x.category IS NOT NULL) DESC LIMIT 1)p ON TRUE
      LEFT JOIN LATERAL(SELECT min(created_at) AS acknowledged_at FROM request_status_history h WHERE h.report_id=r.id AND h.to_status IN ('acknowledged','assigned','in_progress','waiting_external'))ack ON TRUE
      LEFT JOIN LATERAL(SELECT min(created_at) AS resolved_at FROM request_status_history h WHERE h.report_id=r.id AND h.to_status IN ('resolved','closed'))res ON TRUE
      LEFT JOIN LATERAL(SELECT department_id FROM request_assignments a WHERE a.report_id=r.id AND a.active=TRUE ORDER BY a.created_at DESC LIMIT 1)x ON TRUE
      WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR x.department_id=ANY($3::bigint[]))
      ORDER BY r.created_at ASC LIMIT 500`,[admin,wardIds,departmentIds])
   ]);
   return res.json({ok:true,policies:policies.rows,escalation_rules:rules.rows,requests:rows.rows,scope:{all:admin,ward_ids:wardIds,department_ids:departmentIds}});
  }
  const action=String(req.body?.action||'');
  if(action==='scan'){
   if(!admin)return res.status(403).json({ok:false,error:'Only a municipal administrator can run the city-wide SLA and escalation scan.'});
   const result=await scanSlaAndEscalate(user.id);
   return res.json({ok:true,...result});
  }
  if(action==='create_escalation_rule'){
   if(!admin)return res.status(403).json({ok:false,error:'Only a municipal administrator can configure escalation rules.'});
   const b=req.body||{},name=String(b.name||'').trim().slice(0,120),after=Number(b.after_minutes),level=Number(b.escalation_level),role=String(b.target_role||'supervisor');
   if(name.length<3||!Number.isInteger(after)||after<1||!Number.isInteger(level)||level<1||level>10||!['department_head','ward_officer','supervisor','municipal_admin','support_staff'].includes(role))return res.status(400).json({ok:false,error:'Enter a name, positive delay, level 1–10 and supported escalation role.'});
   const {rows}=await db.query('INSERT INTO escalation_rules(name,category,priority,after_minutes,escalation_level,target_role,notify_resident,enabled,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[name,b.category||null,b.priority||null,after,level,role,b.notify_resident!==false,b.enabled===true,user.id]);
   await audit(user.id,'create_escalation_rule','escalation_rule',rows[0].id,{level});
   return res.status(201).json({ok:true,rule:rows[0]});
  }
  return res.status(400).json({ok:false,error:'Unsupported SLA action.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not evaluate SLA or escalation rules.',detail:String(e.message||e)});}
}