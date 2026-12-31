import { db } from 'hatchable';
export const access='public';
export const methods=['POST'];
export default async function(req,res){
 try{
  const id=Number(req.body?.mission_id),note=String(req.body?.note||'').trim().slice(0,500);
  if(!id||note.length<5)return res.status(400).json({ok:false,error:'Choose a mission and add a resolution note of at least 5 characters.'});
  const {rows}=await db.query('SELECT * FROM missions WHERE id=$1',[id]);
  if(!rows.length)return res.status(404).json({ok:false,error:'Mission not found.'});
  const m=rows[0];if(m.status!=='verified_issue')return res.status(409).json({ok:false,error:'Only a confirmed issue can receive a resolution confirmation.'});
  if(m.resolution_confirmed)return res.json({ok:true,mission:m,message:'Resolution was already confirmed.'});
  const {rows:updated}=await db.query("UPDATE missions SET resolution_confirmed=TRUE,resolution_note=$1,points_awarded=points_awarded+5,badges=CASE WHEN 'Resolution Documented'=ANY(badges) THEN badges ELSE array_append(badges,'Resolution Documented') END WHERE id=$2 RETURNING *",[note,id]);
  return res.json({ok:true,mission:updated[0],message:'Resolution evidence recorded. Five bonus points awarded.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not confirm resolution.',detail:String(e.message||e)})}
}