import { db } from 'hatchable';
export const access='admin';
export const methods=['GET','POST','PATCH'];
export default async function(req,res){
 try{
  if(req.method==='GET'){
   const [users,depts,staff,rules,policies,reps,integrations,categories]=await Promise.all([
    db.query('SELECT id,email,name,created_at FROM users ORDER BY created_at DESC LIMIT 500'),
    db.query('SELECT * FROM departments ORDER BY name'),
    db.query(`SELECT sr.id,sr.user_id,u.email,sr.role,sr.department_id,d.name AS department_name,sr.ward_id,w.name AS ward_name,sr.active,sr.created_at
      FROM staff_roles sr LEFT JOIN users u ON u.id=sr.user_id LEFT JOIN departments d ON d.id=sr.department_id LEFT JOIN wards w ON w.id=sr.ward_id ORDER BY sr.created_at DESC LIMIT 500`),
    db.query('SELECT * FROM assignment_rules ORDER BY priority,id'),
    db.query('SELECT * FROM sla_policies ORDER BY created_at DESC'),
    db.query('SELECT * FROM representatives ORDER BY name'),
    db.query('SELECT provider,status,public_config,last_checked_at,updated_at FROM integration_registry ORDER BY provider'),
    db.query('SELECT * FROM app_categories ORDER BY sort_order,name,subcategory')
   ]);
   return res.json({ok:true,users:users.rows,departments:depts.rows,staff:staff.rows,assignment_rules:rules.rows,sla_policies:policies.rows,representatives:reps.rows,integrations:integrations.rows,categories:categories.rows});
  }
  const b=req.body||{},action=String(b.action||'');
  if(action==='department'){
   const name=String(b.name||'').trim().slice(0,120),code=String(b.code||'').trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,30);
   if(name.length<3||code.length<2)return res.status(400).json({ok:false,error:'Department name and a short unique code are required.'});
   const {rows}=await db.query('INSERT INTO departments(code,name,description,public_contact,verification_status) VALUES($1,$2,$3,$4,$5) RETURNING *',[code,name,String(b.description||'').slice(0,500),b.public_contact?String(b.public_contact).slice(0,254):null,b.verified===true?'verified':'unverified']);
   return res.status(201).json({ok:true,department:rows[0]});
  }
  if(action==='staff_role'){
   const userId=String(b.user_id||''),role=String(b.role||''),departmentId=b.department_id?Number(b.department_id):null,wardId=b.ward_id?Number(b.ward_id):null;
   if(userId.length<4||!['municipal_admin','department_head','ward_officer','supervisor','field_worker','support_staff'].includes(role))return res.status(400).json({ok:false,error:'Choose an existing app user and valid staff role.'});
   const {rows:exists}=await db.query('SELECT id FROM users WHERE id=$1',[userId]);if(!exists.length)return res.status(404).json({ok:false,error:'App user was not found.'});
   const {rows}=await db.query('INSERT INTO staff_roles(user_id,role,department_id,ward_id,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *',[userId,role,departmentId,wardId,'project-admin']);
   await db.query('INSERT INTO staff_profiles(user_id,active) VALUES($1,TRUE) ON CONFLICT(user_id) DO NOTHING',[userId]);
   return res.status(201).json({ok:true,staff_role:rows[0]});
  }
  if(action==='assignment_rule'){
   const name=String(b.name||'').trim().slice(0,120),departmentId=Number(b.department_id),wardId=b.ward_id?Number(b.ward_id):null;
   if(name.length<3||!Number.isInteger(departmentId))return res.status(400).json({ok:false,error:'Rule name and department are required.'});
   const {rows}=await db.query('INSERT INTO assignment_rules(name,category,subcategory,ward_id,department_id,priority,enabled) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',[name,b.category||null,b.subcategory||null,wardId,departmentId,Math.max(1,Math.min(10000,Number(b.priority)||100)),b.enabled===true]);
   return res.status(201).json({ok:true,rule:rows[0]});
  }
  if(action==='sla_policy'){
   const name=String(b.name||'').trim().slice(0,120),ack=Number(b.acknowledgement_minutes),resolution=Number(b.resolution_minutes);
   if(name.length<3||!Number.isInteger(ack)||ack<1||!Number.isInteger(resolution)||resolution<1)return res.status(400).json({ok:false,error:'Enter a name and positive acknowledgement/resolution minutes.'});
   const {rows}=await db.query('INSERT INTO sla_policies(name,category,priority,acknowledgement_minutes,resolution_minutes,active) VALUES($1,$2,$3,$4,$5,$6) RETURNING *',[name,b.category||null,b.priority||null,ack,resolution,b.active===true]);
   return res.status(201).json({ok:true,policy:rows[0]});
  }
  if(action==='representative'){
   const name=String(b.name||'').trim().slice(0,120),designation=String(b.designation||'').trim().slice(0,120),jurisdiction=String(b.jurisdiction||'').trim().slice(0,160),source=String(b.source_url||'').trim();
   if(name.length<2||designation.length<2||jurisdiction.length<2||!/^https:\/\//i.test(source))return res.status(400).json({ok:false,error:'Name, designation, jurisdiction and an HTTPS source URL are required.'});
   const verify=b.verified===true;
   const {rows}=await db.query('INSERT INTO representatives(name,designation,jurisdiction,ward_id,public_phone,public_email,office_address,official_url,source_url,verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[name,designation,jurisdiction,b.ward_id?Number(b.ward_id):null,b.public_phone||null,b.public_email||null,b.office_address||null,b.official_url||null,source,verify?new Date().toISOString():null]);
   return res.status(201).json({ok:true,representative:rows[0]});
  }
  if(action==='integration'){
   const provider=String(b.provider||'').trim().toLowerCase(),status=String(b.status||'not_connected');
   if(!['email','whatsapp','helpline','pmc_api','geocoding'].includes(provider)||!['not_connected','configuration_required','configured_unverified','error'].includes(status))return res.status(400).json({ok:false,error:status==='connected'?'A provider can be marked connected only after a real credential and end-to-end verification. Use configured_unverified until tested.':'Invalid integration provider or status.'});
   const config={};for(const k of ['account_label','sender_label','endpoint_label','notes'])if(b[k])config[k]=String(b[k]).slice(0,200);
   const {rows}=await db.query(`INSERT INTO integration_registry(provider,status,public_config,last_checked_at) VALUES($1,$2,$3::jsonb,now())
    ON CONFLICT(provider) DO UPDATE SET status=EXCLUDED.status,public_config=EXCLUDED.public_config,last_checked_at=now(),updated_at=now() RETURNING provider,status,public_config,last_checked_at`,[provider,status,JSON.stringify(config)]);
   return res.json({ok:true,integration:rows[0]});
  }
  if(action==='category'){
   const name=String(b.name||'').trim().slice(0,80),subcategory=String(b.subcategory||'').trim().slice(0,100);
   if(name.length<2)return res.status(400).json({ok:false,error:'Category name is required.'});
   const {rows}=await db.query('INSERT INTO app_categories(name,subcategory,description,sort_order) VALUES($1,$2,$3,$4) ON CONFLICT(name,subcategory) DO UPDATE SET description=EXCLUDED.description,active=TRUE RETURNING *',[name,subcategory,String(b.description||'').slice(0,300),Number(b.sort_order)||0]);
   return res.status(201).json({ok:true,category:rows[0]});
  }
  if(action==='deactivate_staff_role'){
   const id=Number(b.id);if(!Number.isInteger(id))return res.status(400).json({ok:false,error:'Select a staff role.'});
   await db.query('UPDATE staff_roles SET active=FALSE WHERE id=$1',[id]);return res.json({ok:true});
  }
  return res.status(400).json({ok:false,error:'Unsupported admin action.'});
 }catch(e){return res.status(500).json({ok:false,error:'Administration operation failed.',detail:String(e.message||e)});}
}