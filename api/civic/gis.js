import { db } from 'hatchable';
import { requireStaff } from 'lib/civic.js';
export const access='user';
export const methods=['GET'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res);if(!ctx)return;
  const {user,roles}=ctx,admin=roles.some(r=>r.role==='municipal_admin'),wards=roles.map(r=>r.ward_id).filter(Boolean).map(Number),depts=roles.map(r=>r.department_id).filter(Boolean).map(Number);
  const params=[admin,wards,depts,user.id];
  const [reports,orders,observations]=await Promise.all([
   db.query(`SELECT r.id,r.report_code,r.title,r.category,r.status,r.priority,r.latitude,r.longitude,r.ward_id,w.name AS ward_name,n.name AS neighbourhood_name
    FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
    LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments a WHERE a.report_id=r.id AND a.active=TRUE ORDER BY a.created_at DESC LIMIT 1)x ON TRUE
    WHERE r.public_visible=TRUE AND ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR x.department_id=ANY($3::bigint[]) OR x.assigned_user_id=$4)
    ORDER BY r.created_at DESC LIMIT 1500`,params),
   db.query(`SELECT wo.id,wo.work_order_code,wo.title,wo.status,wo.progress,r.latitude,r.longitude,r.ward_id,w.name AS ward_name,n.name AS neighbourhood_name
    FROM work_orders wo JOIN reports r ON r.id=wo.report_id JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
    WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR wo.department_id=ANY($3::bigint[]) OR wo.assigned_user_id=$4)
    ORDER BY wo.created_at DESC LIMIT 1000`,params),
   db.query(`SELECT o.id,o.category,o.latitude,o.longitude,o.severity,o.reliability,o.source_type,o.observed_at,w.name AS ward_name,n.name AS neighbourhood_name
    FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id
    WHERE o.source_type NOT ILIKE '%SIMULATED DEMO DATA%' AND ($1::boolean OR o.ward_id=ANY($2::bigint[]))
    ORDER BY o.observed_at DESC LIMIT 1500`,params)
  ]);
  return res.json({ok:true,scope:{all:admin,wards,departments:depts},reports:reports.rows,work_orders:orders.rows,observations:observations.rows});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load operational GIS layers.',detail:String(e.message||e)});}
}