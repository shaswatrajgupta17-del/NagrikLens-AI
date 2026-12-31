import { db } from 'hatchable';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  const {rows}=await db.query('SELECT name,subcategory,description,sort_order FROM app_categories WHERE active=TRUE ORDER BY sort_order,name,subcategory');
  const unique=[...new Set(rows.map(x=>x.name))];
  return res.json({ok:true,categories:unique,subcategories:rows});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load civic categories.'});}
}