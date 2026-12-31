import { db } from 'hatchable';
export const access='public';
export const methods=['POST'];
export default async function(req,res){
  try{
    const b=req.body||{},id=Number(b.mission_id),outcome=String(b.outcome||''),note=String(b.note||'').trim();
    if(!id||!['confirmed','not_found','inconclusive'].includes(outcome))return res.status(400).json({ok:false,error:'Choose a mission and a valid inspection outcome.'});
    if(note.length<8)return res.status(400).json({ok:false,error:'Add a short inspection note (at least 8 characters).'});
    const {rows:mission}=await db.query('SELECT * FROM missions WHERE id=$1',[id]);
    if(!mission.length)return res.status(404).json({ok:false,error:'Mission not found.'});
    await db.query('INSERT INTO verifications (mission_id,outcome,note) VALUES ($1,$2,$3)',[id,outcome,note]);
    const status=outcome==='confirmed'?'verified_issue':outcome==='not_found'?'not_found':'needs_review';
    const {rows}=await db.query('UPDATE missions SET status=$1 WHERE id=$2 RETURNING *',[status,id]);
    return res.json({ok:true,mission:rows[0],message:'Inspection result saved.'});
  }catch(e){return res.status(500).json({ok:false,error:'Could not save verification.',detail:String(e.message||e)});}
}