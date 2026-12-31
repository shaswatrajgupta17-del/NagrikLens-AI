import { db } from 'hatchable';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  const q=req.query||{},params=[],where=['r.public_visible=TRUE'];
  const add=(clause,value)=>{params.push(value);where.push(clause.replace('?', '$'+params.length));};
  if(q.category)add('r.category=?',String(q.category).slice(0,40));
  if(q.status)add('r.status=?',String(q.status).slice(0,40));
  if(q.priority)add('r.priority=?',String(q.priority).slice(0,20));
  if(q.ward_id&&Number.isInteger(Number(q.ward_id)))add('r.ward_id=?',Number(q.ward_id));
  if(q.neighbourhood_id&&Number.isInteger(Number(q.neighbourhood_id)))add('r.neighbourhood_id=?',Number(q.neighbourhood_id));
  if(q.from){const t=new Date(q.from);if(Number.isFinite(t.getTime()))add('r.created_at>=?',t.toISOString());}
  if(q.to){const t=new Date(q.to);if(Number.isFinite(t.getTime()))add('r.created_at<=?',t.toISOString());}
  if(q.q){
   params.push('%'+String(q.q).trim().slice(0,100).replace(/[%_]/g,'')+'%');
   where.push('(COALESCE(r.title,\'\') ILIKE $'+params.length+' OR r.description ILIKE $'+params.length+' OR COALESCE(r.address,\'\') ILIKE $'+params.length+' OR COALESCE(r.landmark,\'\') ILIKE $'+params.length+')');
  }
  let distanceSelect='NULL::double precision AS distance_km',order='r.created_at DESC',totalParams=params.slice();
  const lat=Number(q.near_lat),lng=Number(q.near_lng),hasPoint=Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180;
  if(hasPoint){
   params.push(lat);const latArg='$'+params.length;
   params.push(lng);const lngArg='$'+params.length;
   const distance='(6371*2*ASIN(SQRT(LEAST(1,POWER(SIN(RADIANS(r.latitude-'+latArg+')/2),2)+COS(RADIANS('+latArg+'))*COS(RADIANS(r.latitude))*POWER(SIN(RADIANS(r.longitude-'+lngArg+')/2),2)))))';
   distanceSelect=distance+' AS distance_km';
   if(q.sort==='nearest')order=distance+' ASC,r.created_at DESC';
   const radius=Number(q.radius_km);
   if(Number.isFinite(radius)&&radius>0&&radius<=100){params.push(radius);where.push(distance+' <= $'+params.length);totalParams=params.slice();}
  }else if(q.sort==='nearest'){
   return res.status(400).json({ok:false,error:'Nearest-first sorting requires a valid current location.'});
  }
  if(q.sort==='oldest')order='r.created_at ASC';
  if(q.sort==='support')order='support_count DESC,r.created_at DESC';
  if(q.sort==='severity')order=`CASE r.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,r.created_at DESC`;
  const page=Math.max(1,Number(q.page)||1),limit=Math.min(50,Math.max(1,Number(q.limit)||20)),offset=(page-1)*limit;
  const clause=where.join(' AND ');
  const [items,total]=await Promise.all([
   db.query(
    `SELECT r.id,r.report_code,r.title,r.subcategory,r.category,r.description,r.latitude,r.longitude,r.address,r.landmark,r.status,r.priority,r.priority_reason,r.merged_into_report_id,r.duplicate_reason,r.channel,r.created_at,r.updated_at,
      w.name AS ward_name,w.code AS ward_code,n.name AS neighbourhood_name,
      COALESCE((SELECT count(*)::int FROM issue_supports s WHERE s.report_id=r.id),0) AS support_count,
      COALESCE((SELECT count(*)::int FROM issue_subscriptions f WHERE f.report_id=r.id),0) AS follower_count,
      COALESCE((SELECT count(*)::int FROM issue_rereports x WHERE x.report_id=r.id),0) AS rereport_count,
      (SELECT d.name FROM request_assignments a JOIN departments d ON d.id=a.department_id WHERE a.report_id=r.id AND a.active=TRUE AND d.active=TRUE AND d.verification_status='verified' ORDER BY a.created_at DESC LIMIT 1) AS department_name,
      ${distanceSelect}
     FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
     WHERE ${clause} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`,params),
   db.query('SELECT count(*)::int AS total FROM reports r WHERE '+clause,totalParams)
  ]);
  return res.json({ok:true,issues:items.rows,total:total.rows[0].total,page,limit,pages:Math.ceil(total.rows[0].total/limit)});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load public issues.',detail:String(e.message||e)});}
}