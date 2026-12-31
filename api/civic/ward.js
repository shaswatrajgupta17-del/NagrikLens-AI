import { db } from 'hatchable';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  const wardId=req.query?.ward_id?Number(req.query.ward_id):null;
  if(wardId&&!Number.isInteger(wardId))return res.status(400).json({ok:false,error:'Invalid ward.'});
  const [wards,rollup]=await Promise.all([
   db.query('SELECT id,code,name,city,latitude,longitude,population FROM wards WHERE ($1::bigint IS NULL OR id=$1) ORDER BY code',[wardId]),
   db.query(`SELECT r.ward_id,count(*)::int AS total,
      count(*) FILTER(WHERE r.status NOT IN ('resolved','closed','rejected','duplicate'))::int AS open,
      count(*) FILTER(WHERE r.status='resolved')::int AS resolved,
      count(*) FILTER(WHERE r.status='reopened')::int AS reopened,
      count(DISTINCT r.neighbourhood_id)::int AS neighbourhoods_with_reports
     FROM reports r WHERE r.public_visible=TRUE GROUP BY r.ward_id`)
  ]);
  const stats=new Map(rollup.rows.map(x=>[Number(x.ward_id),x]));
  const output=[];
  for(const w of wards.rows){
   const [cats,areas]=await Promise.all([
    db.query('SELECT category,count(*)::int AS total FROM reports WHERE ward_id=$1 AND public_visible=TRUE GROUP BY category ORDER BY total DESC',[w.id]),
    db.query(`SELECT n.id,n.name,n.reporting_access,count(r.id)::int AS reports FROM neighbourhoods n LEFT JOIN reports r ON r.neighbourhood_id=n.id AND r.public_visible=TRUE WHERE n.ward_id=$1 GROUP BY n.id ORDER BY n.name`,[w.id])
   ]);
   output.push({...w,stats:stats.get(Number(w.id))||{total:0,open:0,resolved:0,reopened:0},categories:cats.rows,neighbourhoods:areas.rows});
  }
  return res.json({ok:true,wards:output});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load ward intelligence.',detail:String(e.message||e)});}
}