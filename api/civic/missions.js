import { db, storage } from 'hatchable';
import { requireUser, requireStaff, audit, notifyUser, matchesImageMagic } from 'lib/civic.js';
export const access='user';
export const methods=['GET','POST','PATCH'];
export default async function(req,res){
 try{
  if(req.method==='GET'){
   const user=await requireUser(req,res);if(!user)return;
   const [m,p,b,s]=await Promise.all([
    db.query('SELECT mp.mission_id,mp.status AS participation_status,mp.accepted_at,m.title,m.category,m.ward_name,m.neighbourhood_name,m.status AS mission_status,m.priority_score,m.mission_type FROM mission_participants mp JOIN missions m ON m.id=mp.mission_id WHERE mp.user_id=$1 ORDER BY mp.accepted_at DESC',[user.id]),
    db.query('SELECT COALESCE(sum(points),0)::int AS total_points FROM points_ledger WHERE user_id=$1',[user.id]),
    db.query('SELECT badge_code,badge_name,awarded_for,awarded_at FROM user_badges WHERE user_id=$1 ORDER BY awarded_at DESC',[user.id]),
    db.query('SELECT mission_id,outcome,note,review_status,review_note,submitted_at,reviewed_at FROM mission_submissions WHERE user_id=$1 ORDER BY submitted_at DESC',[user.id])
   ]);
   return res.json({ok:true,participations:m.rows,points:p.rows[0].total_points,badges:b.rows,submissions:s.rows});
  }
  const user=await requireUser(req,res);if(!user)return;
  const b=req.body||{},id=Number(b.mission_id),action=String(b.action||'');
  if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'Select a mission.'});
  if(action==='accept'){
   const {rows}=await db.query('SELECT id,status FROM missions WHERE id=$1',[id]);
   if(!rows.length)return res.status(404).json({ok:false,error:'Mission not found.'});
   if(!['assigned','in_progress'].includes(rows[0].status))return res.status(409).json({ok:false,error:'This mission is no longer accepting participants.'});
   const {rows:part}=await db.query('INSERT INTO mission_participants(mission_id,user_id) VALUES($1,$2) ON CONFLICT(mission_id,user_id) DO UPDATE SET status=\'accepted\' RETURNING *',[id,user.id]);
   await audit(user.id,'accept_wardquest_mission','mission',id,{});
   return res.json({ok:true,participation:part[0]});
  }
  if(action==='submit'){
   const outcome=String(b.outcome||''),note=String(b.note||'').trim().slice(0,1000);
   if(!['confirmed','not_found','revisit'].includes(outcome)||note.length<8)return res.status(400).json({ok:false,error:'Provide an inspection outcome and a note of at least 8 characters.'});
   const {rows:part}=await db.query('SELECT id FROM mission_participants WHERE mission_id=$1 AND user_id=$2',[id,user.id]);
   if(!part.length)return res.status(403).json({ok:false,error:'Accept the mission before submitting evidence.'});
   if(!b.evidence_data)return res.status(400).json({ok:false,error:'Attach a field evidence photograph before submitting this mission.'});
   let key=null;
   if(b.evidence_data){
    const raw=String(b.evidence_data),comma=raw.indexOf(','),header=comma>0?raw.slice(0,comma):'',mime=header.startsWith('data:')?header.slice(5).split(';')[0]:'';
    if(!['image/jpeg','image/png','image/webp'].includes(mime)||!header.endsWith(';base64'))return res.status(400).json({ok:false,error:'Evidence must be a JPG, PNG or WebP image.'});
    const bytes=Buffer.from(raw.slice(comma+1),'base64');
    if(!matchesImageMagic(bytes,mime))return res.status(415).json({ok:false,error:'The evidence file does not match its declared image format.'});
    if(!bytes.length||bytes.length>8*1024*1024)return res.status(413).json({ok:false,error:'Evidence image must be under 8 MB.'});
    const ext=mime==='image/jpeg'?'jpg':mime.split('/')[1];key='missions/'+id+'/'+Date.now()+'-'+Math.random().toString(36).slice(2,10)+'.'+ext;
    await storage.put(key,bytes,mime);
   }
   const {rows}=await db.query('INSERT INTO mission_submissions(mission_id,user_id,outcome,note,storage_key) VALUES($1,$2,$3,$4,$5) ON CONFLICT(mission_id,user_id) DO UPDATE SET outcome=EXCLUDED.outcome,note=EXCLUDED.note,storage_key=EXCLUDED.storage_key,review_status=\'pending\',review_note=\'\',reviewed_by=NULL,reviewed_at=NULL,submitted_at=now() WHERE mission_submissions.review_status=\'needs_changes\' RETURNING id,mission_id,outcome,note,review_status,submitted_at',[id,user.id,outcome,note,key]);
   if(!rows.length)return res.status(409).json({ok:false,error:'You have already submitted this mission. Contact a supervisor if a correction is required.'});
   await audit(user.id,'submit_wardquest_evidence','mission_submission',rows[0].id,{mission_id:id,has_photo:!!key});
   return res.status(201).json({ok:true,submission:rows[0],message:'Submission sent for authorised review.'});
  }
  if(action==='review'){
   const ctx=await requireStaff(req,res,['municipal_admin','department_head','ward_officer','supervisor']);if(!ctx)return;
   const sid=Number(b.submission_id),decision=String(b.decision||''),reviewNote=String(b.review_note||'').trim().slice(0,1000);
   if(['rejected','needs_changes'].includes(decision)&&reviewNote.length<8)return res.status(400).json({ok:false,error:'Provide at least 8 characters explaining the review decision.'});
   if(!Number.isInteger(sid)||!['approved','rejected','needs_changes'].includes(decision))return res.status(400).json({ok:false,error:'Select a submission and valid decision.'});
   const {rows:s}=await db.query('SELECT ms.*,m.ward_name,m.id AS mid FROM mission_submissions ms JOIN missions m ON m.id=ms.mission_id WHERE ms.id=$1',[sid]);
   if(!s.length)return res.status(404).json({ok:false,error:'Submission not found.'});
   const row=s[0],{user:reviewer,roles}=ctx;
   const {rows:ward}=await db.query('SELECT id FROM wards WHERE name=$1 LIMIT 1',[row.ward_name]);
   if(!ward.length||!roles.some(r=>r.role==='municipal_admin'||(r.ward_id&&Number(r.ward_id)===Number(ward[0].id))))return res.status(403).json({ok:false,error:'Submission is outside your review scope.'});
   const {rows:updated}=await db.query('UPDATE mission_submissions SET review_status=$1,review_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$4 AND review_status=\'pending\' RETURNING id',[decision,reviewNote,reviewer.id,sid]);
   if(!updated.length)return res.status(409).json({ok:false,error:'This submission has already been reviewed.'});
   if(decision==='approved'){
    const points=row.outcome==='confirmed'?10:row.outcome==='revisit'?2:0;
    if(points)await db.query('INSERT INTO points_ledger(user_id,mission_id,points,reason) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[row.user_id,row.mid,points,'Approved WardQuest field submission']);
    if(row.outcome==='confirmed')await db.query('INSERT INTO user_badges(user_id,badge_code,badge_name,awarded_for) VALUES($1,$2,$3,$4) ON CONFLICT(user_id,badge_code) DO NOTHING',[row.user_id,'FIELD_SCOUT','Field Scout','Approved field observation']);
   }
   await notifyUser(row.user_id,'WardQuest submission reviewed','Your field mission submission was '+decision.replace('_',' ')+'.','mission','/platform.html#missions');
   await audit(reviewer.id,'review_mission_submission','mission_submission',sid,{decision});
   return res.json({ok:true,decision});
  }
  return res.status(400).json({ok:false,error:'Unsupported mission action.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not process WardQuest action.',detail:String(e.message||e)});}
}