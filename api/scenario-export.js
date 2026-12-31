import { db } from 'hatchable';
export const access='admin';
export const methods=['GET'];
export default async function(req,res){
 try{
  const [w,n,r,o,m]=await Promise.all([
   db.query('SELECT id,code,name,city,latitude,longitude,population FROM wards ORDER BY code'),
   db.query('SELECT id,ward_id,name,reporting_access FROM neighbourhoods ORDER BY ward_id,name'),
   db.query('SELECT id,report_code,ward_id,neighbourhood_id,category,latitude,longitude,status,channel,created_at FROM reports WHERE public_visible=TRUE ORDER BY created_at DESC LIMIT 5000'),
   db.query('SELECT id,ward_id,neighbourhood_id,category,latitude,longitude,source_type,reliability,severity,observed_at FROM observations ORDER BY observed_at DESC LIMIT 5000'),
   db.query('SELECT id,candidate_key,title,ward_name,neighbourhood_name,category,priority_score,status,mission_type,outcome,points_awarded,created_at FROM missions ORDER BY created_at DESC LIMIT 1000')
  ]);
  return res.json({
   ok:true,
   scenario:{schemaVersion:1,source:'NagrikLens AI Pune project export',exported_at:new Date().toISOString(),wards:w.rows,neighbourhoods:n.rows,reports:r.rows,observations:o.rows,missions:m.rows},
   privacy:'Contact messages, names, email addresses, free-text report descriptions and inspection notes are excluded. Import restores omitted report descriptions and observation notes as neutral placeholders.'
  });
 }catch(e){return res.status(500).json({ok:false,error:'Could not export scenario.',detail:String(e.message||e)})}
}
