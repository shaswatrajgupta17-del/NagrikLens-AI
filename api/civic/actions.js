import { db } from 'hatchable';
import { requireUser, audit, notifyUser } from 'lib/civic.js';
export const access='public';
export const methods=['GET','POST'];
export default async function(req,res){
  try{
    const id=Number(req.query?.report_id||req.body?.report_id);
    if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'A valid report ID is required.'});
    if(req.method==='GET'){
      const {rows}=await db.query(
        `SELECT r.id,r.report_code,r.title,r.category,r.subcategory,r.description,r.latitude,r.longitude,r.address,r.landmark,r.status,r.channel,r.created_at,r.updated_at,r.ai_image_category,r.ai_image_confidence,r.ai_image_note,
                w.name AS ward_name,w.code AS ward_code,n.name AS neighbourhood_name,
                COALESCE((SELECT count(*)::int FROM issue_supports s WHERE s.report_id=r.id),0) AS support_count,
                COALESCE((SELECT count(*)::int FROM issue_subscriptions f WHERE f.report_id=r.id),0) AS follower_count,
                COALESCE((SELECT count(*)::int FROM issue_rereports x WHERE x.report_id=r.id),0) AS rereport_count
           FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
          WHERE r.id=$1 AND r.public_visible=TRUE`,[id]);
      if(!rows.length)return res.status(404).json({ok:false,error:'Issue not found.'});
      const [history,comments]=await Promise.all([
        db.query('SELECT to_status,note,created_at FROM request_status_history WHERE report_id=$1 AND public_update=TRUE ORDER BY created_at ASC',[id]),
        db.query(`SELECT id,comment,created_at FROM public_comments WHERE report_id=$1 AND moderation_status='published' ORDER BY created_at DESC LIMIT 50`,[id])
      ]);
      return res.json({ok:true,issue:rows[0],history:history.rows,comments:comments.rows});
    }
    const user=await requireUser(req,res);if(!user)return;
    const b=req.body||{},action=String(b.action||'');
    const {rows:reports}=await db.query('SELECT id,user_id,report_code,status,title FROM reports WHERE id=$1 AND public_visible=TRUE',[id]);
    if(!reports.length)return res.status(404).json({ok:false,error:'Issue not found.'});
    const report=reports[0];
    if(action==='support'||action==='follow'){
      const table=action==='support'?'issue_supports':'issue_subscriptions';
      const {rows}=await db.query('INSERT INTO '+table+'(report_id,user_id) VALUES($1,$2) ON CONFLICT(report_id,user_id) DO NOTHING RETURNING id',[id,user.id]);
      await audit(user.id,rows.length?action+'_issue':action+'_already_exists','report',id,{});
      return res.json({ok:true,action,active:true,created:rows.length>0});
    }
    if(action==='re_report'){
      const note=String(b.note||'').trim().slice(0,500);
      if(note.length<5)return res.status(400).json({ok:false,error:'Add a short note confirming the issue still exists.'});
      const lat=b.latitude===undefined?null:Number(b.latitude),lng=b.longitude===undefined?null:Number(b.longitude);
      if((lat===null)!==(lng===null)||(lat!==null&&(!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)))return res.status(400).json({ok:false,error:'Provide valid coordinates or omit both location values.'});
      const {rows}=await db.query('INSERT INTO issue_rereports(report_id,user_id,note,latitude,longitude) VALUES($1,$2,$3,$4,$5) ON CONFLICT(report_id,user_id) DO NOTHING RETURNING id',[id,user.id,note,lat,lng]);
      await audit(user.id,rows.length?'re_report_issue':'re_report_already_exists','report',id,{});
      if(report.user_id&&report.user_id!==user.id)await notifyUser(report.user_id,'Your issue was re-reported','Another resident confirmed that '+report.report_code+' is still present.','rereport','/platform.html#my-requests');
      return res.json({ok:true,created:rows.length>0,message:rows.length?'Your confirmation was recorded.':'You have already re-reported this issue.'});
    }
    if(action==='comment'){
      const comment=String(b.comment||'').trim();
      if(comment.length<3||comment.length>1000)return res.status(400).json({ok:false,error:'Comment must be between 3 and 1,000 characters.'});
      const {rows}=await db.query('INSERT INTO public_comments(report_id,user_id,comment) VALUES($1,$2,$3) RETURNING id,comment,created_at',[id,user.id,comment]);
      return res.status(201).json({ok:true,comment:rows[0]});
    }
    if(action==='resolution_feedback'){
      if(String(report.user_id||'')!==String(user.id))return res.status(403).json({ok:false,error:'Only the report owner can confirm or dispute this resolution.'});
      if(!['resolved','closed'].includes(String(report.status).toLowerCase()))return res.status(409).json({ok:false,error:'Resolution feedback is available after a request is resolved.'});
      const decision=String(b.decision||''),note=String(b.note||'').trim().slice(0,500);
      if(!['confirmed','disputed'].includes(decision))return res.status(400).json({ok:false,error:'Choose confirmed or disputed.'});
      if(decision==='disputed'&&note.length<5)return res.status(400).json({ok:false,error:'Explain why the issue remains unresolved.'});
      await db.query('INSERT INTO resolution_feedback(report_id,user_id,decision,note) VALUES($1,$2,$3,$4) ON CONFLICT(report_id,user_id) DO UPDATE SET decision=EXCLUDED.decision,note=EXCLUDED.note,created_at=now()',[id,user.id,decision,note]);
      if(decision==='disputed'){
        await db.query("UPDATE reports SET status='reopened',updated_at=now() WHERE id=$1",[id]);
        await db.query('INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,TRUE,$5,$6)',[id,report.status,'reopened','Resident disputed the resolution: '+note,user.id,'citizen']);
        const {rows:assignees}=await db.query('SELECT assigned_user_id FROM request_assignments WHERE report_id=$1 AND active=TRUE AND assigned_user_id IS NOT NULL',[id]);
        for(const a of assignees)await notifyUser(a.assigned_user_id,'A resolution was disputed',report.report_code+' was reopened by the resident. '+note,'reopened','/platform.html#operations');
      }
      await audit(user.id,'resolution_feedback','report',id,{decision,note});
      return res.json({ok:true,decision,status:decision==='disputed'?'reopened':report.status,message:decision==='disputed'?'Resolution disputed; the request has been reopened.':'Thank you for confirming the resolution.'});
    }
    if(action==='reopen'){
      if(String(report.user_id||'')!==String(user.id))return res.status(403).json({ok:false,error:'Only the report owner can reopen this request.'});
      if(!['resolved','closed'].includes(String(report.status).toLowerCase()))return res.status(409).json({ok:false,error:'Only a resolved or closed request can be reopened.'});
      const note=String(b.note||'').trim().slice(0,500);if(note.length<5)return res.status(400).json({ok:false,error:'Explain why the issue remains unresolved.'});
      await db.query('UPDATE reports SET status=\'reopened\',updated_at=now() WHERE id=$1',[id]);
      await db.query('INSERT INTO request_status_history(report_id,from_status,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,$4,TRUE,$5,$6)',[id,report.status,'reopened',note,user.id,'citizen']);
      const {rows:assignees}=await db.query('SELECT assigned_user_id FROM request_assignments WHERE report_id=$1 AND active=TRUE',[id]);
      for(const a of assignees)await notifyUser(a.assigned_user_id,'A request was reopened',report.report_code+' has been reopened by the resident.','reopened','/platform.html#operations');
      await audit(user.id,'reopen_request','report',id,{note});
      return res.json({ok:true,status:'reopened'});
    }
    return res.status(400).json({ok:false,error:'Unsupported issue action.'});
  }catch(e){return res.status(500).json({ok:false,error:'Could not process the issue action.',detail:String(e.message||e)});}
}