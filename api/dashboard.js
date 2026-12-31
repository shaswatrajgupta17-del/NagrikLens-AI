import { db } from 'hatchable';
import { buildCandidates, evaluateAtK, evaluateNeighbourhoodsAtK, spatialClusters, coverageAwareRank } from 'lib/intelligence.js';
export const access='public';
export const methods=['GET'];
const isDemo=o=>/simulated demo data|synthetic demo/i.test(String(o.source_type||'').toLowerCase());
export default async function(req,res){
 try{
  const [w,n,r,o,m,t]=await Promise.all([
   db.query('SELECT id,code,name,city,latitude,longitude,population FROM wards ORDER BY code'),
   db.query('SELECT n.id,n.ward_id,n.name,n.reporting_access,w.name AS ward_name,w.code AS ward_code FROM neighbourhoods n JOIN wards w ON w.id=n.ward_id ORDER BY w.code,n.name'),
   db.query(`SELECT r.id,r.report_code,r.ward_id,r.neighbourhood_id,r.category,r.description,r.latitude,r.longitude,r.status,r.priority,r.severity,r.merged_into_report_id,r.created_at,r.channel,r.title,r.subcategory,r.address,r.landmark,r.anonymous_public,
      w.name AS ward_name,n.name AS neighbourhood_name
      FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
      WHERE r.public_visible=TRUE ORDER BY r.created_at DESC LIMIT 200`),
   db.query('SELECT o.id,o.ward_id,o.neighbourhood_id,o.category,o.latitude,o.longitude,o.source_type,o.reliability,o.severity,o.observed_at,w.name AS ward_name,n.name AS neighbourhood_name FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id ORDER BY o.observed_at DESC'),
   db.query('SELECT id,title,ward_name,neighbourhood_name,category,latitude,longitude,priority_score,status,mission_type,created_at FROM missions ORDER BY created_at DESC LIMIT 50'),
   db.query('SELECT ward_id,neighbourhood_id,category,latitude,longitude,issue_key FROM ground_truth_issues')
  ]);
  const wards=w.rows,neighbourhoods=n.rows,reports=r.rows,allObservations=o.rows,missions=m.rows,truth=t.rows;
  const simulatedObservations=allObservations.filter(isDemo),operationalObservations=allObservations.filter(x=>!isDemo(x));
  const candidates=coverageAwareRank(buildCandidates(operationalObservations,neighbourhoods,reports));
  const evaluationCandidates=coverageAwareRank(buildCandidates(allObservations,neighbourhoods,reports));
  const clusters=spatialClusters([...reports,...operationalObservations]);
  const baseline=reports.map(x=>({...x,score:0})).sort((a,b)=>{
   const ac=reports.filter(z=>Number(z.neighbourhood_id)===Number(a.neighbourhood_id)).length;
   const bc=reports.filter(z=>Number(z.neighbourhood_id)===Number(b.neighbourhood_id)).length;
   return bc-ac;
  });
  const baselineEval=evaluateAtK(baseline,truth,5),evaluation=evaluateAtK(evaluationCandidates,truth,5);
  const fairness={baseline:evaluateNeighbourhoodsAtK(baseline,truth,neighbourhoods,5),nagriklens:evaluateNeighbourhoodsAtK(evaluationCandidates,truth,neighbourhoods,5)};
  const wardStats=wards.map(ward=>{
   const ns=neighbourhoods.filter(x=>Number(x.ward_id)===Number(ward.id)),ids=new Set(ns.map(x=>Number(x.id)));
   return {...ward,
    report_count:reports.filter(x=>ids.has(Number(x.neighbourhood_id))).length,
    observation_count:operationalObservations.filter(x=>ids.has(Number(x.neighbourhood_id))).length,
    simulated_observation_count:simulatedObservations.filter(x=>ids.has(Number(x.neighbourhood_id))).length,
    neighbourhood_count:ns.length,
    avg_access:ns.length?Math.round(ns.reduce((sum,x)=>sum+Number(x.reporting_access),0)/ns.length):0};
  });
  const observations=operationalObservations;
  const publicCandidates=candidates.map(({note,...candidate})=>candidate);
  return res.json({ok:true,wards:wardStats,neighbourhoods,reports,observations,candidates:publicCandidates,clusters,missions,
   provenance:{reports:'Citizen-submitted project records; not necessarily PMC-synced.',operational_observations:operationalObservations.length,simulated_observations:simulatedObservations.length,ground_truth_records:truth.length,synthetic_data_excluded_from_operational_candidates:true,simulation_note:simulatedObservations.length?'Synthetic demo observations are excluded from the public operational map and candidate count. They are used only in prototype evaluation.':'No synthetic demo observations are currently stored.'},
   evaluation:{baseline:baselineEval,nagrikLens:evaluation,fairness,inspection_budget:5,ground_truth_count:truth.length,label:'Prototype evaluation only; not field-validated.'},
   stats:{reports:reports.length,observations:operationalObservations.length,simulated_observations:simulatedObservations.length,candidates:candidates.length,missions:missions.length,high_priority:candidates.filter(x=>x.priority==='High').length}});
 }catch(e){return res.status(500).json({ok:false,error:'Could not load dashboard data.',detail:String(e.message||e)});}
}