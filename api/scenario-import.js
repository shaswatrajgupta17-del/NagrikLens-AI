import { db } from 'hatchable';

export const access='admin';
export const methods=['POST'];

const CATEGORIES=['Waste','Drainage','Road','Streetlight','Other'];
const CHANNELS=['Sahaaya app','WhatsApp','Helpline'];

function safeText(value,max,label){
  const text=String(value??'').trim();
  if(!text||text.length>max||/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)||/(\+?\d[\d\s().-]{7,}\d)/.test(text)){
    throw new Error(label+' is missing, too long or appears to contain personal contact information.');
  }
  return text;
}
function safeReportCode(value){
  const code=String(value??'').trim();
  if(!/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/.test(code)){
    throw new Error('A report code must be 3 to 80 letters, numbers, hyphens or underscores.');
  }
  return code;
}
function finiteCoordinate(value,min,max,label){
  const number=Number(value);
  if(!Number.isFinite(number)||number<min||number>max)throw new Error('A record has an invalid '+label+'.');
  return number;
}
function positiveId(value,label){
  const number=Number(value);
  if(!Number.isInteger(number)||number<=0)throw new Error('A record has an invalid '+label+'.');
  return number;
}

export default async function(req,res){
  try{
    const body=req.body||{};
    const source=body.scenario&&typeof body.scenario==='object'?body.scenario:body;
    const rawReports=Array.isArray(source.reports)?source.reports:[];
    const rawObservations=Array.isArray(source.observations)?source.observations:[];
    if(!rawReports.length&&!rawObservations.length)return res.status(400).json({ok:false,error:'Provide at least one report or observation.'});
    if(rawReports.length+rawObservations.length>5000)return res.status(400).json({ok:false,error:'Import limit is 5,000 records per request.'});

    const {rows:areas}=await db.query('SELECT n.id AS neighbourhood_id,n.ward_id FROM neighbourhoods n JOIN wards w ON w.id=n.ward_id');
    const areaWard=new Map(areas.map(row=>[Number(row.neighbourhood_id),Number(row.ward_id)]));
    const reportCodes=new Set();
    const reports=rawReports.map(record=>{
      const category=String(record?.category||'');
      if(!CATEGORIES.includes(category))throw new Error('A report has an unsupported category.');
      const report_code=safeReportCode(record.report_code);
      if(reportCodes.has(report_code))throw new Error('The scenario contains the same report code more than once.');
      reportCodes.add(report_code);
      const ward_id=positiveId(record.ward_id,'ward');
      const neighbourhood_id=positiveId(record.neighbourhood_id,'neighbourhood');
      if(areaWard.get(neighbourhood_id)!==ward_id)throw new Error('A report neighbourhood does not belong to its selected ward.');
      const description=record.description==null||String(record.description).trim()===''
        ?'Imported '+category+' report (original description omitted from privacy-safe export).'
        :safeText(record.description,500,'Report description');
      const latitude=finiteCoordinate(record.latitude,-90,90,'latitude');
      const longitude=finiteCoordinate(record.longitude,-180,180,'longitude');
      const channel=CHANNELS.includes(String(record.channel))?String(record.channel):'Sahaaya app';
      return {report_code,ward_id,neighbourhood_id,category,description,latitude,longitude,channel};
    });

    const observationKeys=new Set();
    const observations=rawObservations.map(record=>{
      const category=String(record?.category||'');
      if(!CATEGORIES.includes(category))throw new Error('An observation has an unsupported category.');
      const ward_id=positiveId(record.ward_id,'ward');
      const neighbourhood_id=positiveId(record.neighbourhood_id,'neighbourhood');
      if(areaWard.get(neighbourhood_id)!==ward_id)throw new Error('An observation neighbourhood does not belong to its selected ward.');
      const note=record.note==null||String(record.note).trim()===''
        ?'Imported '+category+' observation (original note omitted from privacy-safe export).'
        :safeText(record.note,500,'Observation note');
      const source_type=safeText(record.source_type||'Organizer import',80,'Observation source');
      const latitude=finiteCoordinate(record.latitude,-90,90,'latitude');
      const longitude=finiteCoordinate(record.longitude,-180,180,'longitude');
      const reliability=record.reliability==null?0.7:Number(record.reliability);
      const severity=record.severity==null?3:Number(record.severity);
      const observedAt=record.observed_at==null||record.observed_at===''?null:new Date(record.observed_at);
      if(!Number.isFinite(reliability)||reliability<0||reliability>1)throw new Error('Observation reliability must be between 0 and 1.');
      if(!Number.isInteger(severity)||severity<1||severity>5)throw new Error('Observation severity must be an integer from 1 to 5.');
      if(observedAt&&!Number.isFinite(observedAt.getTime()))throw new Error('An observation has an invalid observed_at timestamp.');
      const observed_at=observedAt?observedAt.toISOString():null;
      const key=[ward_id,neighbourhood_id,category,note,latitude,longitude,source_type,reliability,severity,observed_at||''].join('|');
      if(observationKeys.has(key))return null;
      observationKeys.add(key);
      return {ward_id,neighbourhood_id,category,note,latitude,longitude,source_type,reliability,severity,observed_at};
    }).filter(Boolean);

    if(!reports.length&&!observations.length)return res.status(400).json({ok:false,error:'No valid report or observation records were found.'});

    const statements=[];
    if(reports.length){
      statements.push({
        sql:`INSERT INTO reports(report_code,ward_id,neighbourhood_id,category,description,latitude,longitude,status,channel)
             SELECT x.report_code,x.ward_id,x.neighbourhood_id,x.category,x.description,x.latitude,x.longitude,'received',x.channel
             FROM jsonb_to_recordset($1::jsonb) AS x(report_code text,ward_id bigint,neighbourhood_id bigint,category text,description text,latitude double precision,longitude double precision,channel text)
             ON CONFLICT(report_code) DO NOTHING`,
        params:[JSON.stringify(reports)]
      });
    }
    if(observations.length){
      statements.push({
        sql:`INSERT INTO observations(ward_id,neighbourhood_id,category,note,latitude,longitude,source_type,reliability,severity,observed_at)
             SELECT x.ward_id,x.neighbourhood_id,x.category,x.note,x.latitude,x.longitude,x.source_type,x.reliability,x.severity,
                    COALESCE(NULLIF(x.observed_at,'')::timestamptz,now())
             FROM jsonb_to_recordset($1::jsonb) AS x(ward_id bigint,neighbourhood_id bigint,category text,note text,latitude double precision,longitude double precision,source_type text,reliability numeric,severity integer,observed_at text)
             WHERE NOT EXISTS (
               SELECT 1 FROM observations existing
               WHERE existing.ward_id=x.ward_id AND existing.neighbourhood_id=x.neighbourhood_id
                 AND existing.category=x.category AND existing.latitude=x.latitude AND existing.longitude=x.longitude
                 AND existing.source_type=x.source_type AND existing.reliability=x.reliability AND existing.severity=x.severity
                 AND ((NULLIF(x.observed_at,'') IS NOT NULL AND existing.observed_at BETWEEN x.observed_at::timestamptz-INTERVAL '10 milliseconds' AND x.observed_at::timestamptz+INTERVAL '10 milliseconds')
                   OR (NULLIF(x.observed_at,'') IS NULL AND existing.note=x.note))
             )`,
        params:[JSON.stringify(observations)]
      });
    }

    const transaction=await db.transaction(statements);
    const addedReports=reports.length?Number(transaction.results?.[0]?.rowCount||0):0;
    const observationResult=statements.length===2?transaction.results?.[1]:transaction.results?.[0];
    const addedObservations=observations.length?Number(observationResult?.rowCount||0):0;
    return res.status(201).json({
      ok:true,added_reports:addedReports,added_observations:addedObservations,
      skipped_reports:reports.length-addedReports,skipped_observations:observations.length-addedObservations,
      missions_in_export:Array.isArray(source.missions)?source.missions.length:0,
      message:'Scenario imported atomically. Reports and observations were restored; exported mission history remains a reference snapshot and was not recreated.'
    });
  }catch(e){
    console.error('Scenario import rejected',String(e.message||e));
    return res.status(400).json({ok:false,error:e.message||'Could not import scenario. No records were imported.'});
  }
}
