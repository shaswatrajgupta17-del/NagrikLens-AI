import { db, storage } from 'hatchable';
import { requireStaff } from 'lib/civic.js';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  if(req.query?.work_order_id){
   const ctx=await requireStaff(req,res);if(!ctx)return;
   const id=Number(req.query.work_order_id);
   if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'Invalid work order.'});
   const {user,roles}=ctx,admin=roles.some(r=>r.role==='municipal_admin'),depts=roles.map(r=>r.department_id).filter(Boolean).map(Number),wards=roles.map(r=>r.ward_id).filter(Boolean).map(Number);
   const {rows}=await db.query('SELECT wo.id,wo.department_id,r.ward_id,wo.assigned_user_id FROM work_orders wo JOIN reports r ON r.id=wo.report_id WHERE wo.id=$1',[id]);
   if(!rows.length)return res.status(404).json({ok:false,error:'Work order not found.'});
   const wo=rows[0];if(!admin&&!depts.includes(Number(wo.department_id))&&!wards.includes(Number(wo.ward_id))&&wo.assigned_user_id!==user.id)return res.status(403).json({ok:false,error:'Work order is outside your scope.'});
   const {rows:e}=await db.query('SELECT id,evidence_type,mime_type,size_bytes,caption,created_at,storage_key FROM work_order_evidence WHERE work_order_id=$1 ORDER BY created_at DESC',[id]);
   const files=await Promise.all(e.map(async x=>({id:x.id,evidence_type:x.evidence_type,mime_type:x.mime_type,size_bytes:x.size_bytes,caption:x.caption,created_at:x.created_at,url:await storage.url(x.storage_key,{ttl:300})})));
   return res.json({ok:true,evidence:files});
  }
  const id=Number(req.query?.report_id);
  if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'Invalid report.'});
  const {rows:r}=await db.query('SELECT image_key FROM reports WHERE id=$1 AND public_visible=TRUE',[id]);
  if(!r.length)return res.status(404).json({ok:false,error:'Issue not found.'});
  const {rows:m}=await db.query('SELECT id,media_type,storage_key,mime_type,caption,created_at FROM issue_media WHERE report_id=$1 AND public_visible=TRUE ORDER BY created_at',[id]);
  const mediaRows=m.length?m:(r[0].image_key?[{media_type:'image',storage_key:r[0].image_key,mime_type:'image/unknown',caption:'Citizen-submitted issue photograph',created_at:null}]:[]);
  const files=await Promise.all(mediaRows.map(async x=>({media_type:x.media_type,mime_type:x.mime_type,caption:x.caption,created_at:x.created_at,url:await storage.url(x.storage_key,{ttl:300})})));
  return res.json({ok:true,media:files});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load evidence files.',detail:String(e.message||e)});}
}