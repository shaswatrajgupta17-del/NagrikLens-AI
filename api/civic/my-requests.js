import { db } from 'hatchable';
import { requireUser } from 'lib/civic.js';
export const access='user';
export const methods=['GET'];
export default async function(req,res){
 try{
  const user=await requireUser(req,res);if(!user)return;
  const {rows}=await db.query(
   `SELECT r.id,r.report_code,r.title,r.category,r.subcategory,r.description,r.latitude,r.longitude,r.address,r.landmark,r.status,r.merged_into_report_id,r.duplicate_reason,r.created_at,r.updated_at,r.ai_image_category,r.ai_image_confidence,r.ai_image_note,
    w.name AS ward_name,n.name AS neighbourhood_name,
    (SELECT d.name FROM request_assignments a JOIN departments d ON d.id=a.department_id WHERE a.report_id=r.id AND a.active=TRUE AND d.active=TRUE AND d.verification_status='verified' ORDER BY a.created_at DESC LIMIT 1) AS department_name,
    (SELECT json_agg(json_build_object('status',h.to_status,'note',h.note,'created_at',h.created_at) ORDER BY h.created_at) FROM request_status_history h WHERE h.report_id=r.id AND h.public_update=TRUE) AS history
    FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
    WHERE r.user_id=$1 ORDER BY r.created_at DESC LIMIT 200`,[user.id]);
  return res.json({ok:true,requests:rows});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load your requests.'});}
}