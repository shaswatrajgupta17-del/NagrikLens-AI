import { db } from 'hatchable';
export const access='admin';
export const methods=['POST'];
const categories=['Waste','Drainage','Road','Streetlight','Other'];
function safeText(v,max){const s=String(v||'').trim();if(!s||s.length>max||/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(s)||/(\+?\d[\d\s().-]{7,}\d)/.test(s))throw new Error('Scenario contains missing, oversized or potentially personal text. Remove personal details before importing.');return s}
export default async function(req,res){
 try{
  const b=req.body||{},reports=Array.isArray(b.reports)?b.reports:[],observations=Array.isArray(b.observations)?b.observations:[];
  if(!reports.length&&!observations.length)return res.status(400).json({ok:false,error:'Provide at least one report or observation.'});
  if(reports.length+observations.length>5000)return res.status(400).json({ok:false,error:'Import limit is 5,000 records per request.'});
  let addedReports=0,addedObservations=0;
  for(const r of reports){
   const code=safeText(r.report_code,80),description=safeText(r.description,500),category=safeText(r.category,40),ward=Number(r.ward_id),neighbourhood=Number(r.neighbourhood_id),lat=Number(r.latitude),lng=Number(r.longitude);
   if(!categories.includes(category)||!ward||!neighbourhood||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)throw new Error('A report has invalid category, ward, neighbourhood or coordinates.');
   await db.query("INSERT INTO reports(report_code,ward_id,neighbourhood_id,category,description,latitude,longitude,status) VALUES($1,$2,$3,$4,$5,$6,$7,'received') ON CONFLICT(report_code) DO NOTHING",[code,ward,neighbourhood,category,description,lat,lng]);addedReports++;
  }
  for(const o of observations){
   const category=safeText(o.category,40),note=safeText(o.note,500),source=safeText(o.source_type||'Organizer import',80),ward=Number(o.ward_id),neighbourhood=Number(o.neighbourhood_id),lat=Number(o.latitude),lng=Number(o.longitude),reliability=Math.max(0,Math.min(1,Number(o.reliability||.7))),severity=Math.max(1,Math.min(5,Number(o.severity||3)));
   if(!categories.includes(category)||!ward||!neighbourhood||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)throw new Error('An observation has invalid category, ward, neighbourhood or coordinates.');
   await db.query('INSERT INTO observations(ward_id,neighbourhood_id,category,note,latitude,longitude,source_type,reliability,severity) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[ward,neighbourhood,category,note,lat,lng,source,reliability,severity]);addedObservations++;
  }
  return res.status(201).json({ok:true,added_reports:addedReports,added_observations:addedObservations,message:'Scenario records imported. Existing data was preserved.'});
 }catch(e){return res.status(400).json({ok:false,error:e.message||'Could not import scenario.'})}
}