import { db } from 'hatchable';
import { requireStaff, canSeeReport } from 'lib/civic.js';
export const access='user';
export const methods=['GET'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res);if(!ctx)return;
  const id=Number(req.query?.report_id);if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'A request ID is required.'});
  const {rows}=await db.query(`SELECT r.id,r.report_code,r.category,r.description,r.status,r.severity,r.image_key,r.ward_id,r.created_at,a.department_id,a.assigned_user_id
   FROM reports r LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1)a ON TRUE WHERE r.id=$1`,[id]);
  if(!rows.length)return res.status(404).json({ok:false,error:'Request not found.'});
  if(!canSeeReport(ctx.roles,rows[0]))return res.status(403).json({ok:false,error:'Request is outside your operational scope.'});
  const r=rows[0], [support,rereports,media,age]=await Promise.all([
    db.query('SELECT count(*)::int AS n FROM issue_supports WHERE report_id=$1',[id]),
    db.query('SELECT count(*)::int AS n FROM issue_rereports WHERE report_id=$1',[id]),
    db.query('SELECT count(*)::int AS n FROM issue_media WHERE report_id=$1 AND media_type=\'image\'',[id]),
    db.query('SELECT extract(epoch FROM (now()-created_at))/86400 AS days FROM reports WHERE id=$1',[id])
  ]);
  const text=String(r.description||'').toLowerCase(),severity=Math.min(5,Math.max(1,Number(r.severity)||3));
  const factors=[
   {name:'Resident-reported severity',points:severity*10,detail:'Severity entered by the reporter; not an official risk assessment.'},
   {name:'Resident support',points:Math.min(10,support.rows[0].n*2),detail:support.rows[0].n+' unique supporters.'},
   {name:'Independent re-reports',points:Math.min(15,rereports.rows[0].n*5),detail:rereports.rows[0].n+' distinct residents confirmed the issue remains.'},
   {name:'Age of unresolved request',points:Math.min(10,Math.floor(Number(age.rows[0].days||0)/2)),detail:Math.floor(Number(age.rows[0].days||0))+' days since submission.'},
   {name:'Photographic evidence',points:media.rows[0].n?5:0,detail:media.rows[0].n?'An image is attached; it has not independently been validated.':'No image attachment.'}
  ];
  const safetyWords=['sewage','overflow','live wire','exposed wire','electrical hazard','school','hospital','waterlogging','accident','danger'];
  const found=safetyWords.filter(x=>text.includes(x));
  if(found.length)factors.push({name:'Potential safety language',points:Math.min(15,found.length*5),detail:'Description includes: '+found.join(', ')+'. Human review is required.'});
  const score=Math.min(100,factors.reduce((sum,x)=>sum+x.points,0));
  const suggested=score>=80?'critical':score>=60?'high':score>=35?'medium':'low';
  return res.json({ok:true,report_id:id,score,suggested_priority:suggested,method:'Transparent rule-based triage heuristic; not a trained or calibrated risk model.',factors,human_review_required:true});
 }catch(e){return res.status(500).json({ok:false,error:'Could not calculate a triage recommendation.',detail:String(e.message||e)});}
}