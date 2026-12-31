import { db } from 'hatchable';
import { buildCandidates, coverageAwareRank, evaluateAtK, evaluateNeighbourhoodsAtK, spatialClusters } from 'lib/intelligence.js';
import { findDuplicateGroups } from 'lib/round2.js';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  const [w,n,r,o,t,m,reviewRows]=await Promise.all([
   db.query('SELECT * FROM wards ORDER BY code'),
   db.query('SELECT n.*,w.name AS ward_name,w.code AS ward_code FROM neighbourhoods n JOIN wards w ON w.id=n.ward_id ORDER BY w.code,n.name'),
   db.query('SELECT r.*,w.name AS ward_name,n.name AS neighbourhood_name FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id ORDER BY r.created_at DESC LIMIT 500'),
   db.query('SELECT o.*,w.name AS ward_name,n.name AS neighbourhood_name FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id ORDER BY o.observed_at DESC'),
   db.query('SELECT * FROM ground_truth_issues'),
   db.query('SELECT * FROM missions ORDER BY created_at DESC LIMIT 100'),
   db.query("SELECT group_key FROM duplicate_group_reviews WHERE status='reviewed'")
  ]);
  const wards=w.rows,areas=n.rows,reports=r.rows,observations=o.rows,truth=t.rows;
  const candidates=coverageAwareRank(buildCandidates(observations,areas,reports));
  const reportGroups=findDuplicateGroups(reports);
  const clusters=spatialClusters([...reports.map(x=>({...x,source_type:'citizen report'})),...observations]);
  const reportCounts=new Map();for(const report of reports)reportCounts.set(Number(report.neighbourhood_id),(reportCounts.get(Number(report.neighbourhood_id))||0)+1);const baseline=[...reports].sort((a,b)=>(reportCounts.get(Number(b.neighbourhood_id))||0)-(reportCounts.get(Number(a.neighbourhood_id))||0));
  const baselineMetrics=evaluateAtK(baseline,truth,5),proposedMetrics=evaluateAtK(candidates,truth,5);
  const fairness={baseline:evaluateNeighbourhoodsAtK(baseline,truth,areas,5),nagriklens:evaluateNeighbourhoodsAtK(candidates,truth,areas,5)};
  return res.json({ok:true,summary:{wards:wards.length,neighbourhoods:areas.length,reports:reports.length,observations:observations.length,candidates:candidates.length,clusters:clusters.length,duplicate_groups:reportGroups.filter(x=>x.isDuplicate).length},rankings:{reportsOnly:baseline.slice(0,5),nagrikLens:candidates.slice(0,5)},candidates,duplicateGroups:reportGroups,reviewedGroups:reviewRows.rows.map(x=>x.group_key),spatialClusters:clusters,metrics:{baseline:baselineMetrics,nagrikLens:proposedMetrics,recallGapReduction:fairness.baseline.disparity-fairness.nagriklens.disparity},fairness,missions:m.rows});
 }catch(e){return res.status(500).json({ok:false,error:'Could not calculate the analysis bundle.',detail:String(e.message||e)})}
}