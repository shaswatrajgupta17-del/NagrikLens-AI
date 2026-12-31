import { db } from 'hatchable';
import { audit, notifyUser } from 'lib/civic.js';

export async function scanSlaAndEscalate(actorUserId=null) {
 const {rows}=await db.query(`SELECT r.id,r.report_code,r.user_id,r.status,r.category,r.priority,r.created_at,r.ward_id,
      p.acknowledgement_minutes,p.resolution_minutes,a.department_id,ack.acknowledged_at,res.resolved_at
   FROM reports r
   JOIN LATERAL(SELECT * FROM sla_policies x WHERE x.active=TRUE AND (x.category IS NULL OR x.category=r.category)
     ORDER BY (x.category IS NOT NULL) DESC LIMIT 1)p ON TRUE
   LEFT JOIN LATERAL(SELECT department_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1)a ON TRUE
   LEFT JOIN LATERAL(SELECT min(created_at) AS acknowledged_at FROM request_status_history h
     WHERE h.report_id=r.id AND h.to_status IN ('acknowledged','assigned','in_progress','waiting_external'))ack ON TRUE
   LEFT JOIN LATERAL(SELECT min(created_at) AS resolved_at FROM request_status_history h
     WHERE h.report_id=r.id AND h.to_status IN ('resolved','closed'))res ON TRUE
   WHERE r.status NOT IN ('rejected','duplicate')
   ORDER BY r.created_at ASC LIMIT 500`);
 let acknowledgementOverdue=0,resolutionOverdue=0,newEscalations=0;
 const now=Date.now();
 for(const r of rows){
  const created=new Date(r.created_at).getTime();
  if(!Number.isFinite(created))continue;
  const ageMinutes=Math.max(0,(now-created)/60000);
  const ackDeadline=created+Number(r.acknowledgement_minutes)*60000;
  const resolutionDeadline=created+Number(r.resolution_minutes)*60000;
  const ackLate=r.acknowledged_at?new Date(r.acknowledged_at).getTime()>ackDeadline:now>ackDeadline;
  const resolutionLate=r.resolved_at?new Date(r.resolved_at).getTime()>resolutionDeadline:now>resolutionDeadline;
  if(ackLate){
   const {rows:created}=await db.query(
    `INSERT INTO sla_events(report_id,event_type,due_at,note) VALUES($1,$2,$3,$4)
     ON CONFLICT(report_id,event_type) DO NOTHING RETURNING id`,
    [r.id,'acknowledgement_overdue',new Date(ackDeadline).toISOString(),r.acknowledged_at?'Acknowledgement was recorded after the configured target.':'Acknowledgement target exceeded without an acknowledgement.']);
   if(created.length)acknowledgementOverdue++;
  }
  if(resolutionLate){
   const {rows:created}=await db.query(
    `INSERT INTO sla_events(report_id,event_type,due_at,note) VALUES($1,$2,$3,$4)
     ON CONFLICT(report_id,event_type) DO NOTHING RETURNING id`,
    [r.id,'resolution_overdue',new Date(resolutionDeadline).toISOString(),r.resolved_at?'Resolution was recorded after the configured target.':'Resolution target exceeded without a resolution.']);
   if(created.length)resolutionOverdue++;
  }
  const unresolved=!['resolved','closed','rejected','duplicate'].includes(r.status);
  if(!unresolved)continue;
  const rules=await db.query(`SELECT * FROM escalation_rules WHERE enabled=TRUE AND after_minutes<=$1
    AND (category IS NULL OR category=$2) AND (priority IS NULL OR priority=$3)
    ORDER BY escalation_level`,[Math.floor(ageMinutes),r.category,r.priority]);
  for(const rule of rules.rows){
   const {rows:created}=await db.query(
    `INSERT INTO escalation_events(report_id,escalation_level,reason,actor_user_id) VALUES($1,$2,$3,$4)
     ON CONFLICT(report_id,escalation_level) DO NOTHING RETURNING id`,
    [r.id,rule.escalation_level,'Rule: '+rule.name+' · '+rule.after_minutes+' minutes after submission.',actorUserId]);
   if(!created.length)continue;
   const recipients=await db.query(`SELECT DISTINCT sr.user_id FROM staff_roles sr
      JOIN staff_profiles sp ON sp.user_id=sr.user_id
     WHERE sr.active=TRUE AND sp.active=TRUE AND sp.availability<>'unavailable'
       AND sr.role=$1
       AND ($2::boolean OR ($3::bigint IS NOT NULL AND sr.department_id=$3) OR ($4::bigint IS NOT NULL AND sr.ward_id=$4))`,
    [rule.target_role,rule.target_role==='municipal_admin',r.department_id||null,r.ward_id||null]);
   for(const staff of recipients.rows)await notifyUser(staff.user_id,'Civic request escalated',
     r.report_code+' has reached escalation level '+rule.escalation_level+'.','escalation','/platform.html#operations');
   if(rule.notify_resident&&r.user_id)await notifyUser(r.user_id,'Your civic request has been escalated',
     r.report_code+' has been referred for additional review.','escalation','/platform.html#my-requests');
   newEscalations++;
  }
 }
 await audit(actorUserId,'run_sla_escalation_scan','sla',0,
  {acknowledgement_overdue:acknowledgementOverdue,resolution_overdue:resolutionOverdue,new_escalations:newEscalations,trigger:actorUserId?'staff':'scheduler'});
 return {scanned:rows.length,acknowledgement_overdue:acknowledgementOverdue,resolution_overdue:resolutionOverdue,new_escalations:newEscalations};
}
