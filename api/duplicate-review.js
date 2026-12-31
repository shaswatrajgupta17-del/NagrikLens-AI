import { db } from 'hatchable';
export const access='public';
export const methods=['POST'];
export default async function(req,res){
 try{
  const key=String(req.body?.group_key||'').trim(),note=String(req.body?.note||'').trim().slice(0,500);
  if(!/^[A-Za-z0-9_-]{3,500}$/.test(key))return res.status(400).json({ok:false,error:'Invalid duplicate group key.'});
  await db.query("INSERT INTO duplicate_group_reviews(group_key,status,note) VALUES($1,'reviewed',$2) ON CONFLICT(group_key) DO UPDATE SET status='reviewed',note=EXCLUDED.note,reviewed_at=now()",[key,note]);
  return res.json({ok:true,group_key:key,status:'reviewed'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not save duplicate review.',detail:String(e.message||e)})}
}