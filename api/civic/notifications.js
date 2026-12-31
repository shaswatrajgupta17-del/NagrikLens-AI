import { db } from 'hatchable';
import { requireUser } from 'lib/civic.js';
export const access='user';
export const methods=['GET','PATCH'];
export default async function(req,res){
 try{
  const user=await requireUser(req,res);if(!user)return;
  if(req.method==='GET'){
   const {rows}=await db.query('SELECT id,title,body,kind,href,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',[user.id]);
   return res.json({ok:true,notifications:rows,unread:rows.filter(x=>!x.read_at).length});
  }
  const b=req.body||{};
  if(b.all===true){await db.query('UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL',[user.id]);return res.json({ok:true,marked:'all'});}
  const id=Number(b.id);if(!Number.isInteger(id)||id<=0)return res.status(400).json({ok:false,error:'Select a notification.'});
  await db.query('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2',[id,user.id]);
  return res.json({ok:true,marked:id});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load notifications.',detail:String(e.message||e)});}
}