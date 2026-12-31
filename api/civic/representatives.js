import { db } from 'hatchable';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  const ward=req.query?.ward_id?Number(req.query.ward_id):null;
  const params=[],where=['active=TRUE','verified_at IS NOT NULL'];
  if(ward){params.push(ward);where.push('ward_id=$'+params.length);}
  const {rows}=await db.query('SELECT id,name,designation,jurisdiction,ward_id,public_phone,public_email,office_address,official_url,source_url,verified_at FROM representatives WHERE '+where.join(' AND ')+' ORDER BY name LIMIT 200',params);
  return res.json({ok:true,representatives:rows,note:'Only records explicitly verified by an authorised administrator are shown.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load verified public profiles.'});}
}