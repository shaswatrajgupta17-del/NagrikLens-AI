import { db } from 'hatchable';
import { requireStaff } from 'lib/civic.js';
import { buildCandidates, coverageAwareRank, evaluateAtK, evaluateNeighbourhoodsAtK, spatialClusters } from 'lib/intelligence.js';
import { findDuplicateGroups } from 'lib/round2.js';
export const access='user';
export const methods=['GET'];
const isDemo=o=>/simulated demo data|synthetic demo/i.test(String(o.source_type||'').toLowerCase());
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res);if(!ctx)return;
  const {user,roles}=ctx,admin=roles.some(r=>r.role==='municipal_admin');
  const wardIds=[...new Set(roles.map(x=>x.ward_id).filter(Boolean).map(Number))];
  const departmentIds=[...new Set(roles.map(x=>x.department_id).filter(Boolean).map(Number))];
  const scope=[admin,wardIds,departmentIds,user.id];
  const [w,n,r,o,t,m]=await Promise.all([
   db.query(`SELECT DISTINCT w.* FROM wards w
    WHERE $1::boolean OR w.id=ANY($2::bigint[]) OR EXISTS(SELECT 1 FROM department_wards dw WHERE dw.ward_id=w.id AND dw.department_id=ANY($3::bigint[]))
    ORDER BY w.code`,scope),
   db.query(`SELECT DISTINCT n.*,w.name AS ward_name,w.code AS ward_code FROM neighbourhoods n
    JOIN wards w ON w.id=n.ward_id
    WHERE $1::boolean OR w.id=ANY($2::bigint[]) OR EXISTS(SELECT 1 FROM department_wards dw WHERE dw.ward_id=w.id AND dw.department_id=ANY($3::bigint[]))
    ORDER BY w.code,n.name`,scope),
   db.query(`SELECT r.id,r.report_code,r.ward_id,r.neighbourhood_id,r.category,r.description,r.latitude,r.longitude,r.status,r.priority,r.severity,r.merged_into_report_id,r.created_at,r.ai_image_category,r.ai_image_confidence,r.ai_image_note,r.channel,r.title,r.subcategory,r.address,r.landmark,r.anonymous_public,r.public_visible,r.updated_at,w.name AS ward_name,n.name AS neighbourhood_name
    FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id
    LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments x WHERE x.report_id=r.id AND x.active=TRUE ORDER BY x.created_at DESC LIMIT 1)a ON TRUE
    WHERE $1::boolean OR r.ward_id=ANY($2::bigint[]) OR a.department_id=ANY($3::bigint[]) OR a.assigned_user_id=$4
    ORDER BY r.created_at DESC LIMIT 500`,scope),
   db.query(`SELECT o.*,w.name AS ward_name,n.name AS neighbourhood_name FROM observations o
    JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id
    WHERE $1::boolean OR o.ward_id=ANY($2::bigint[]) OR EXISTS(SELECT 1 FROM department_wards dw WHERE dw.ward_id=o.ward_id AND dw.department_id=ANY($3::bigint[]))
    ORDER BY o.observed_at DESC LIMIT 2000`,scope),
   db.query(`SELECT gt.* FROM ground_truth_issues gt
    WHERE $1::boolean OR gt.ward_id=ANY($2::bigint[]) OR EXISTS(SELECT 1 FROM department_wards dw WHERE dw.ward_id=gt.ward_id AND dw.department_id=ANY($3::bigint[]))`,scope),
   db.query(`SELECT m.* FROM missions m JOIN wards w ON w.name=m.ward_name
    WHERE $1::boolean OR w.id=ANY($2::bigint[]) OR EXISTS(SELECT 1 FROM department_wards dw WHERE dw.ward_id=w.id AND dw.department_id=ANY($3::bigint[]))
    ORDER BY m.created_at DESC LIMIT 100`,scope)
  ]);
  const wards=w.rows,areas=n.rows,reports=r.rows,observations=o.rows,truth=t.rows,missions=m.rows;
  const simulatedObservations=observations.filter(isDemo),operationalObservations=observations.filter(x=>!isDemo(x));
  const operationalCandidates=coverageAwareRank(buildCandidates(operationalObservations,areas,reports));
  const evaluationCandidates=coverageAwareRank(buildCandidates(observations,areas,reports));
  const reportGroups=findDuplicateGroups(reports);
  const clusters=spatialClusters([...reports.map(x=>({...x,source_type:'citizen report'})),...operationalObservations]);
  const reportCounts=new Map();
  for(const report of reports)reportCounts.set(Number(report.neighbourhood_id),(reportCounts.get(Number(report.neighbourhood_id))||0)+1);
  const baseline=[...reports].sort((a,b)=>(reportCounts.get(Number(b.neighbourhood_id))||0)-(reportCounts.get(Number(a.neighbourhood_id))||0));
  const baselineMetrics=evaluateAtK(baseline,truth,5),proposedMetrics=evaluateAtK(evaluationCandidates,truth,5);
  const fairness={baseline:evaluateNeighbourhoodsAtK(baseline,truth,areas,5),nagriklens:evaluateNeighbourhoodsAtK(evaluationCandidates,truth,areas,5)};
  const groups=reportGroups.filter(x=>x.isDuplicate),keys=groups.map(x=>x.key);
  let reviewed=[];
  if(keys.length){
   const {rows}=await db.query("SELECT group_key FROM duplicate_group_reviews WHERE status IN ('reviewed','dismissed','merged') AND group_key=ANY($1::text[])",[keys]);
   reviewed=rows.map(x=>x.group_key);
  }
  return res.json({ok:true,scope:{all:admin,ward_ids:wardIds,department_ids:departmentIds},
   provenance:{simulated_observations:simulatedObservations.length,operational_observations:operationalObservations.length,ground_truth_records:truth.length,evaluation_label:'Prototype evaluation only; synthetic demo observations and configured ground-truth records are not real field reports or municipal performance.'},
   summary:{wards:wards.length,neighbourhoods:areas.length,reports:reports.length,observations:operationalObservations.length,simulated_observations:simulatedObservations.length,operational_observations:operationalObservations.length,candidates:operationalCandidates.length,clusters:clusters.length,duplicate_groups:groups.length},
   rankings:{reportsOnly:baseline.slice(0,5),nagrikLens:evaluationCandidates.slice(0,5),operational:operationalCandidates.slice(0,5)},
   candidates:operationalCandidates,duplicateGroups:groups,reviewedGroups:reviewed,spatialClusters:clusters,
   metrics:{baseline:baselineMetrics,nagrikLens:proposedMetrics,recallGapReduction:fairness.baseline.disparity-fairness.nagriklens.disparity},
   fairness,missions});
 }catch(e){return res.status(500).json({ok:false,error:'Could not calculate the permission-scoped analysis bundle.',detail:String(e.message||e)});}
}