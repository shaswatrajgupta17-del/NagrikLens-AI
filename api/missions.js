import { db } from 'hatchable';
export const access='public';
export const methods=['GET','POST'];
export default async function(req,res){
  try{
    if(req.method==='GET'){
      const {rows}=await db.query('SELECT * FROM missions ORDER BY created_at DESC LIMIT 100');
      return res.json({ok:true,missions:rows});
    }
    const b=req.body||{},key=String(b.candidate_key||'');
    if(!/^OBS-[0-9]+$/.test(key))return res.status(400).json({ok:false,error:'Choose a valid inspection candidate.'});
    const {rows:obs}=await db.query('SELECT o.*,w.name AS ward_name,n.name AS neighbourhood_name FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id WHERE o.id=$1',[Number(key.slice(4))]);
    if(!obs.length)return res.status(404).json({ok:false,error:'Candidate not found.'});
    const o=obs[0];
    const {rows:active}=await db.query('SELECT id FROM missions WHERE candidate_key=$1 LIMIT 1',[key]);
    if(active.length)return res.status(409).json({ok:false,error:'This candidate already has a mission record.'});
    const {rows}=await db.query('INSERT INTO missions (candidate_key,title,ward_name,neighbourhood_name,category,latitude,longitude,priority_score,assigned_to) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *',[key,'Inspect '+o.category+' concern',o.ward_name,o.neighbourhood_name,o.category,o.latitude,o.longitude,Number(b.priority_score||65),String(b.assigned_to||'Field team').slice(0,80)]);
    return res.status(201).json({ok:true,mission:rows[0]});
  }catch(e){return res.status(500).json({ok:false,error:'Could not create mission.',detail:String(e.message||e)});}
}