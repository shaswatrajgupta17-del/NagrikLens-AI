import { db } from 'hatchable';
import { requireStaff, audit } from 'lib/civic.js';
export const access='user';
export const methods=['GET','POST','PATCH'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res,['municipal_admin']);if(!ctx)return;
  const {user}=ctx;
  if(req.method==='GET'){
   const [users,depts,staff,rules,policies,reps,integrations,categories,pending,pendingMissions]=await Promise.all([
    db.query('SELECT id,email,name,created_at FROM users ORDER BY created_at DESC LIMIT 500'),
    db.query(`SELECT d.*,
  COALESCE((SELECT json_agg(json_build_object('ward_id',dw.ward_id,'ward_name',w.name,'ward_code',w.code) ORDER BY w.code) FROM department_wards dw JOIN wards w ON w.id=dw.ward_id WHERE dw.department_id=d.id),'[]'::json) AS ward_coverage,
  COALESCE((SELECT json_agg(json_build_object('category',dc.category_name,'subcategory',dc.subcategory) ORDER BY dc.category_name,dc.subcategory) FROM department_categories dc WHERE dc.department_id=d.id),'[]'::json) AS category_coverage
 FROM departments d ORDER BY d.name`),
    db.query(`SELECT sr.id,sr.user_id,u.email,sr.role,sr.department_id,d.name AS department_name,sr.ward_id,w.name AS ward_name,sr.active,sr.created_at
      FROM staff_roles sr LEFT JOIN users u ON u.id=sr.user_id LEFT JOIN departments d ON d.id=sr.department_id LEFT JOIN wards w ON w.id=sr.ward_id ORDER BY sr.created_at DESC LIMIT 500`),
    db.query('SELECT * FROM assignment_rules ORDER BY priority,id'),
    db.query('SELECT * FROM sla_policies ORDER BY created_at DESC'),
    db.query('SELECT * FROM representatives ORDER BY name'),
    db.query('SELECT provider,status,public_config,last_checked_at,updated_at FROM integration_registry ORDER BY provider'),
    db.query('SELECT * FROM app_categories ORDER BY sort_order,name,subcategory'),
    db.query("SELECT id,report_id,comment,created_at FROM public_comments WHERE moderation_status='pending' ORDER BY created_at ASC LIMIT 100"),
    db.query("SELECT ms.id,ms.mission_id,ms.user_id,ms.outcome,ms.note,ms.review_note,ms.submitted_at,m.title,m.ward_name,m.neighbourhood_name FROM mission_submissions ms JOIN missions m ON m.id=ms.mission_id WHERE ms.review_status='pending' ORDER BY ms.submitted_at ASC LIMIT 100")
   ]);
   return res.json({ok:true,users:users.rows,departments:depts.rows,staff:staff.rows,assignment_rules:rules.rows,sla_policies:policies.rows,representatives:reps.rows,integrations:integrations.rows,categories:categories.rows,pending_comments:pending.rows,pending_missions:pendingMissions.rows});
  }
  const b=req.body||{},action=String(b.action||'');
  if(action==='department'){
   const name=String(b.name||'').trim().slice(0,120),code=String(b.code||'').trim().toUpperCase().replace(/[^A-Z0-9_-]/g,'').slice(0,30);
   if(name.length<3||code.length<2)return res.status(400).json({ok:false,error:'Department name and a short unique code are required.'});
   const head=b.head_user_id?String(b.head_user_id):null;
   if(head){const {rows:u}=await db.query('SELECT id FROM users WHERE id=$1',[head]);if(!u.length)return res.status(404).json({ok:false,error:'Department head app user was not found.'});}
   const {rows}=await db.query('INSERT INTO departments(code,name,description,verification_status,head_user_id,public_contact,office_address) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING *',
    [code,name,String(b.description||'').slice(0,500),b.verified===true?'verified':'unverified',head,String(b.public_contact||'').slice(0,80)||null,String(b.office_address||'').slice(0,250)||null]);
   const department=rows[0];
   const wardIds=Array.isArray(b.ward_ids)?[...new Set(b.ward_ids.map(Number).filter(Number.isInteger))]:[];
   for(const wardId of wardIds){const {rows:valid}=await db.query('SELECT id FROM wards WHERE id=$1',[wardId]);if(valid.length)await db.query('INSERT INTO department_wards(department_id,ward_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[department.id,wardId]);}
   const categories=Array.isArray(b.categories)?b.categories:[];
   for(const c of categories){const category=String(c.category||'').slice(0,80),subcategory=String(c.subcategory||'').slice(0,100);if(category)await db.query('INSERT INTO department_categories(department_id,category_name,subcategory) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[department.id,category,subcategory]);}
   await audit(user.id,'create_department','department',department.id,{code,ward_ids:wardIds,category_count:categories.length});
   return res.status(201).json({ok:true,department});
  }
  if(action==='staff_role'){
   const uid=String(b.user_id||''),role=String(b.role||''),dept=b.department_id?Number(b.department_id):null,ward=b.ward_id?Number(b.ward_id):null;
   if(uid.length<4||!['department_head','ward_officer','supervisor','field_worker','support_staff'].includes(role))return res.status(400).json({ok:false,error:'Select an existing app user and a permitted staff role.'});
   if((dept&&!Number.isInteger(dept))||(ward&&!Number.isInteger(ward)))return res.status(400).json({ok:false,error:'Invalid department or ward.'});
   const {rows:exists}=await db.query('SELECT id FROM users WHERE id=$1',[uid]);if(!exists.length)return res.status(404).json({ok:false,error:'App user was not found.'});
   const {rows}=await db.query('INSERT INTO staff_roles(user_id,role,department_id,ward_id,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *',[uid,role,dept,ward,user.id]);
   const display=String(b.display_name||'').trim().slice(0,100),designation=String(b.designation||'').trim().slice(0,100),phone=String(b.work_phone||'').trim().slice(0,30)||null,availability=['available','busy','unavailable'].includes(String(b.availability))?String(b.availability):'available';
   await db.query(`INSERT INTO staff_profiles(user_id,active,full_name,display_name,designation,work_phone,availability)
    VALUES($1,TRUE,$2,$2,$3,$4,$5)
    ON CONFLICT(user_id) DO UPDATE SET active=TRUE,full_name=EXCLUDED.full_name,display_name=EXCLUDED.display_name,designation=EXCLUDED.designation,work_phone=EXCLUDED.work_phone,availability=EXCLUDED.availability,updated_at=now()`,
    [uid,display,designation,phone,availability]);
   await audit(user.id,'assign_staff_role','staff_role',rows[0].id,{user_id:uid,role,department_id:dept,ward_id:ward});
   return res.status(201).json({ok:true,staff_role:rows[0]});
  }
  if(action==='deactivate_staff_role'){
   const id=Number(b.id);if(!Number.isInteger(id))return res.status(400).json({ok:false,error:'Select a staff role.'});
   await db.query('UPDATE staff_roles SET active=FALSE WHERE id=$1',[id]);await audit(user.id,'deactivate_staff_role','staff_role',id,{});
   return res.json({ok:true});
  }
  if(action==='assignment_rule'){
   const name=String(b.name||'').trim().slice(0,120),dept=Number(b.department_id),ward=b.ward_id?Number(b.ward_id):null,assignee=b.assignee_user_id?String(b.assignee_user_id):null;
   if(name.length<3||!Number.isInteger(dept))return res.status(400).json({ok:false,error:'Rule name and department are required.'});
   if(assignee){const {rows:u}=await db.query("SELECT user_id FROM staff_roles WHERE user_id=$1 AND active=TRUE AND role='field_worker' AND department_id=$2 LIMIT 1",[assignee,dept]);if(!u.length)return res.status(400).json({ok:false,error:'Selected assignee is not an active field worker in this department.'});}
   const severityMin=b.severity_min?Number(b.severity_min):null,severityMax=b.severity_max?Number(b.severity_max):null,day=b.day_of_week===''||b.day_of_week===undefined?null:Number(b.day_of_week);
   if(severityMin!==null&&(!Number.isInteger(severityMin)||severityMin<1||severityMin>5))return res.status(400).json({ok:false,error:'Minimum severity must be 1–5.'});
   if(severityMax!==null&&(!Number.isInteger(severityMax)||severityMax<1||severityMax>5))return res.status(400).json({ok:false,error:'Maximum severity must be 1–5.'});
   if(severityMin!==null&&severityMax!==null&&severityMin>severityMax)return res.status(400).json({ok:false,error:'Minimum severity cannot exceed maximum severity.'});
   if(day!==null&&(!Number.isInteger(day)||day<0||day>6))return res.status(400).json({ok:false,error:'Day of week must be 0–6.'});
   const startTime=b.start_time?String(b.start_time):null,endTime=b.end_time?String(b.end_time):null;
   const timePattern=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
   if((startTime&&!timePattern.test(startTime))||(endTime&&!timePattern.test(endTime)))return res.status(400).json({ok:false,error:'Start and end times must use 24-hour HH:MM format.'});
   if(startTime&&endTime&&startTime>=endTime)return res.status(400).json({ok:false,error:'End time must be later than start time; overnight rules should be split into separate rules.'});
   const {rows}=await db.query('INSERT INTO assignment_rules(name,category,ward_id,department_id,priority,enabled,subcategory,severity_min,severity_max,day_of_week,start_time,end_time,assignee_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *',
    [name,b.category||null,ward,dept,Math.max(1,Math.min(10000,Number(b.priority)||100)),b.enabled===true,b.subcategory||null,severityMin,severityMax,day,startTime,endTime,assignee]);
   await audit(user.id,'create_assignment_rule','assignment_rule',rows[0].id,{});
   return res.status(201).json({ok:true,rule:rows[0]});
  }
  if(action==='sla_policy'){
   const name=String(b.name||'').trim().slice(0,120),ack=Number(b.acknowledgement_minutes),resolution=Number(b.resolution_minutes);
   if(name.length<3||!Number.isInteger(ack)||ack<1||!Number.isInteger(resolution)||resolution<1)return res.status(400).json({ok:false,error:'Enter a name and positive acknowledgement/resolution minutes.'});
   const {rows}=await db.query('INSERT INTO sla_policies(name,category,acknowledgement_minutes,resolution_minutes,active) VALUES($1,$2,$3,$4,$5) RETURNING *',[name,b.category||null,ack,resolution,b.active===true]);
   await audit(user.id,'create_sla_policy','sla_policy',rows[0].id,{active:rows[0].active});
   return res.status(201).json({ok:true,policy:rows[0]});
  }
  if(action==='representative'){
   const name=String(b.name||'').trim().slice(0,120),designation=String(b.designation||'').trim().slice(0,120),jurisdiction=String(b.jurisdiction||'').trim().slice(0,160),source=String(b.source_url||'').trim();
   if(name.length<2||designation.length<2||jurisdiction.length<2||!/^https:\/\//i.test(source))return res.status(400).json({ok:false,error:'Name, designation, jurisdiction and an HTTPS source URL are required.'});
   const {rows}=await db.query('INSERT INTO representatives(name,designation,jurisdiction,ward_id,public_phone,public_email,office_address,official_url,source_url,verified_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *',[name,designation,jurisdiction,b.ward_id?Number(b.ward_id):null,b.public_phone||null,b.public_email||null,b.office_address||null,b.official_url||null,source,b.verified===true?new Date().toISOString():null]);
   await audit(user.id,'create_representative_record','representative',rows[0].id,{verified:!!rows[0].verified_at});
   return res.status(201).json({ok:true,representative:rows[0]});
  }
  if(action==='category'){
   const name=String(b.name||'').trim().slice(0,80),subcategory=String(b.subcategory||'').trim().slice(0,100);
   if(name.length<2)return res.status(400).json({ok:false,error:'Category name is required.'});
   const {rows}=await db.query('INSERT INTO app_categories(name,subcategory,description,sort_order) VALUES($1,$2,$3,$4) ON CONFLICT(name,subcategory) DO UPDATE SET description=EXCLUDED.description,active=TRUE RETURNING *',[name,subcategory,String(b.description||'').slice(0,300),Number(b.sort_order)||0]);
   await audit(user.id,'save_category','category',rows[0].id,{});
   return res.status(201).json({ok:true,category:rows[0]});
  }
  if(action==='moderate_comment'){
   const id=Number(b.id),decision=String(b.decision||'');
   if(!Number.isInteger(id)||!['published','rejected'].includes(decision))return res.status(400).json({ok:false,error:'Select a pending comment and a moderation decision.'});
   const {rows}=await db.query('UPDATE public_comments SET moderation_status=$1 WHERE id=$2 AND moderation_status=\'pending\' RETURNING id,report_id',[decision,id]);
   if(!rows.length)return res.status(404).json({ok:false,error:'Pending comment not found.'});
   await audit(user.id,'moderate_public_comment','public_comment',id,{decision});
   return res.json({ok:true,comment:rows[0],decision});
  }
  if(action==='integration'){
   const provider=String(b.provider||'').toLowerCase(),status=String(b.status||'');
   if(!['email','whatsapp','helpline','pmc_api','geocoding'].includes(provider)||!['not_connected','configuration_required','configured_unverified','error'].includes(status))return res.status(400).json({ok:false,error:'Invalid provider or state. Only successful verification can set connected.'});
   const publicConfig={};for(const k of ['account_label','endpoint_label','sender_label','notes'])if(b[k])publicConfig[k]=String(b[k]).slice(0,200);
   const {rows}=await db.query(`INSERT INTO integration_registry(provider,status,public_config,last_checked_at) VALUES($1,$2,$3::jsonb,now())
    ON CONFLICT(provider) DO UPDATE SET status=EXCLUDED.status,public_config=EXCLUDED.public_config,last_checked_at=now(),updated_at=now() RETURNING provider,status,public_config,last_checked_at`,[provider,status,JSON.stringify(publicConfig)]);
   await audit(user.id,'update_integration_status','integration',provider,{status});
   return res.json({ok:true,integration:rows[0]});
  }
  return res.status(400).json({ok:false,error:'Unsupported administration action.'});
 }catch(e){return res.status(500).json({ok:false,error:'Administration operation failed.',detail:String(e.message||e)});}
}