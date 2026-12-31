import { db } from 'hatchable';
import { getUser, requireUser, requireStaff, audit } from 'lib/civic.js';

export const access='public';
export const methods=['GET','POST'];

const DAY=86400000;

export default async function(req,res){
 try{
  const user=await getUser(req);
  if(req.method==='GET'){
   const {rows}=await db.query(`
    SELECT c.id,c.title,c.description,c.challenge_type,c.ward_id,w.name AS ward_name,
      c.start_at,c.end_at,c.target_count,c.reward_points,c.status,c.created_at,
      CASE WHEN $1::text IS NULL THEN FALSE ELSE EXISTS(
        SELECT 1 FROM community_challenge_participants cp WHERE cp.challenge_id=c.id AND cp.user_id=$1
      ) END AS joined,
      CASE WHEN $1::text IS NULL THEN 0 ELSE (
        SELECT count(*)::int
        FROM mission_submissions ms JOIN missions m ON m.id=ms.mission_id
        WHERE ms.user_id=$1 AND ms.review_status='approved'
          AND ms.reviewed_at>=c.start_at AND ms.reviewed_at<=c.end_at
          AND (c.ward_id IS NULL OR m.ward_name=w.name)
      ) END AS progress,
      CASE WHEN $1::text IS NULL THEN FALSE ELSE EXISTS(
        SELECT 1 FROM points_ledger pl WHERE pl.user_id=$1 AND pl.challenge_id=c.id
      ) END AS reward_claimed,
      CASE WHEN c.status='completed' THEN 'completed'
        WHEN now()<c.start_at THEN 'upcoming'
        WHEN now()>c.end_at THEN 'ended' ELSE 'active' END AS challenge_state
    FROM community_challenges c LEFT JOIN wards w ON w.id=c.ward_id
    WHERE c.status IN ('active','completed') AND c.end_at>=now()-INTERVAL '30 days'
    ORDER BY (c.status='active') DESC,c.start_at DESC,c.id DESC
   `,[user?.id||null]);
   return res.json({ok:true,challenges:rows});
  }

  const b=req.body||{},action=String(b.action||'');
  if(action==='create'){
   const ctx=await requireStaff(req,res,['municipal_admin']);if(!ctx)return;
   const title=String(b.title||'').trim(),description=String(b.description||'').trim().slice(0,500);
   const wardId=b.ward_id?Number(b.ward_id):null;
   const start=new Date(b.start_at),end=new Date(b.end_at);
   const target=Number(b.target_count),reward=Number(b.reward_points);
   if(title.length<3||title.length>120||description.length<10)return res.status(400).json({ok:false,error:'Enter a title and a description of at least 10 characters.'});
   if(wardId!==null&&(!Number.isInteger(wardId)||wardId<=0))return res.status(400).json({ok:false,error:'Choose a valid ward or all wards.'});
   if(wardId!==null){const {rows}=await db.query('SELECT id FROM wards WHERE id=$1',[wardId]);if(!rows.length)return res.status(400).json({ok:false,error:'The selected ward does not exist.'});}
   if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start||end-start>90*DAY)return res.status(400).json({ok:false,error:'Choose a valid challenge window of no more than 90 days.'});
   if(!Number.isInteger(target)||target<1||target>500||!Number.isInteger(reward)||reward<1||reward>500)return res.status(400).json({ok:false,error:'Target and reward must be whole numbers between 1 and 500.'});
   const status=b.activate===true?'active':'draft';
   const {rows}=await db.query(`
    INSERT INTO community_challenges(title,description,ward_id,start_at,end_at,target_count,reward_points,status,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
    RETURNING id,title,status,start_at,end_at,target_count,reward_points
   `,[title,description,wardId,start.toISOString(),end.toISOString(),target,reward,status,ctx.user.id]);
   await audit(ctx.user.id,'create_community_challenge','community_challenge',rows[0].id,{status,target_count:target,ward_id:wardId});
   return res.status(201).json({ok:true,challenge:rows[0],message:status==='active'?'Community challenge published.':'Draft challenge saved.'});
  }

  if(action==='join'){
   const current=await requireUser(req,res);if(!current)return;
   const id=Number(b.challenge_id);
   if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'Select a valid community challenge.'});
   const {rows:c}=await db.query(`SELECT id,title,status,start_at,end_at FROM community_challenges WHERE id=$1`,[id]);
   if(!c.length)return res.status(404).json({ok:false,error:'Community challenge not found.'});
   if(c[0].status!=='active'||new Date(c[0].start_at)>new Date()||new Date(c[0].end_at)<new Date())return res.status(409).json({ok:false,error:'This challenge is not currently accepting participants.'});
   const {rows}=await db.query(`INSERT INTO community_challenge_participants(challenge_id,user_id)
    VALUES($1,$2) ON CONFLICT(challenge_id,user_id) DO NOTHING RETURNING id`,[id,current.id]);
   if(!rows.length)return res.status(409).json({ok:false,error:'You have already joined this challenge.'});
   await audit(current.id,'join_community_challenge','community_challenge',id,{});
   return res.json({ok:true,joined:true,message:'You joined the community challenge.'});
  }

  if(action==='claim_reward'){
   const current=await requireUser(req,res);if(!current)return;
   const id=Number(b.challenge_id);
   if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'Select a valid community challenge.'});
   const {rows:c}=await db.query(`
    SELECT c.id,c.title,c.status,c.start_at,c.end_at,c.target_count,c.reward_points,w.name AS ward_name,
      EXISTS(SELECT 1 FROM community_challenge_participants cp WHERE cp.challenge_id=c.id AND cp.user_id=$1) AS joined,
      (SELECT count(*)::int FROM mission_submissions ms JOIN missions m ON m.id=ms.mission_id
       WHERE ms.user_id=$1 AND ms.review_status='approved'
        AND ms.reviewed_at>=c.start_at AND ms.reviewed_at<=c.end_at
        AND (c.ward_id IS NULL OR m.ward_name=w.name)) AS progress,
      EXISTS(SELECT 1 FROM points_ledger pl WHERE pl.user_id=$1 AND pl.challenge_id=c.id) AS reward_claimed
    FROM community_challenges c LEFT JOIN wards w ON w.id=c.ward_id WHERE c.id=$2
   `,[current.id,id]);
   if(!c.length)return res.status(404).json({ok:false,error:'Community challenge not found.'});
   const challenge=c[0];
   if(!challenge.joined)return res.status(403).json({ok:false,error:'Join the challenge before claiming its reward.'});
   if(challenge.reward_claimed)return res.status(409).json({ok:false,error:'The reward for this challenge has already been claimed.'});
   if(Number(challenge.progress)<Number(challenge.target_count))return res.status(409).json({ok:false,error:'Complete the required number of approved field missions before claiming the reward.'});
   const {rows:reward}=await db.query(`
    INSERT INTO points_ledger(user_id,mission_id,challenge_id,points,reason)
    VALUES($1,NULL,$2,$3,$4)
    ON CONFLICT (user_id,challenge_id) WHERE challenge_id IS NOT NULL DO NOTHING
    RETURNING id,points
   `,[current.id,id,challenge.reward_points,'Community challenge completion: '+challenge.title]);
   if(!reward.length)return res.status(409).json({ok:false,error:'The reward has already been claimed.'});
   await audit(current.id,'claim_community_challenge_reward','community_challenge',id,{points:reward[0].points});
   return res.json({ok:true,points:reward[0].points,message:'Community challenge completed. Bonus points added to your ledger.'});
  }

  return res.status(400).json({ok:false,error:'Unsupported community challenge action.'});
 }catch(e){
  return res.status(500).json({ok:false,error:'Could not process the community challenge.',detail:String(e.message||e)});
 }
}
