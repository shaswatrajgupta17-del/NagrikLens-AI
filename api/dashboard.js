import { db } from 'hatchable';
import { buildCandidates, evaluateAtK, evaluateNeighbourhoodsAtK, spatialClusters, coverageAwareRank } from 'lib/intelligence.js';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
  try{
    const [w,n,r,o,m,t]=await Promise.all([
      db.query('SELECT * FROM wards ORDER BY code'),
      db.query('SELECT n.*,w.name AS ward_name,w.code AS ward_code FROM neighbourhoods n JOIN wards w ON w.id=n.ward_id ORDER BY w.code,n.name'),
      db.query('SELECT r.*,w.name AS ward_name,n.name AS neighbourhood_name FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id ORDER BY r.created_at DESC LIMIT 200'),
      db.query('SELECT o.*,w.name AS ward_name,n.name AS neighbourhood_name FROM observations o JOIN wards w ON w.id=o.ward_id JOIN neighbourhoods n ON n.id=o.neighbourhood_id ORDER BY o.observed_at DESC'),
      db.query('SELECT * FROM missions ORDER BY created_at DESC LIMIT 50'),
      db.query('SELECT * FROM ground_truth_issues')
    ]);
    const wards=w.rows, neighbourhoods=n.rows, reports=r.rows, observations=o.rows, missions=m.rows, truth=t.rows;
    const candidates=coverageAwareRank(buildCandidates(observations,neighbourhoods,reports));
    const clusters=spatialClusters([...reports,...observations]);
    const baseline=reports.map(x=>({...x,score:0})).sort((a,b)=>{
      const ac=reports.filter(z=>Number(z.neighbourhood_id)===Number(a.neighbourhood_id)).length;
      const bc=reports.filter(z=>Number(z.neighbourhood_id)===Number(b.neighbourhood_id)).length;
      return bc-ac;
    });
    const baseEval=evaluateAtK(baseline,truth,5), smartEval=evaluateAtK(candidates,truth,5);
    const fairness={baseline:evaluateNeighbourhoodsAtK(baseline,truth,neighbourhoods,5),nagriklens:evaluateNeighbourhoodsAtK(candidates,truth,neighbourhoods,5)};
    const wardStats=wards.map(ward=>{
      const ns=neighbourhoods.filter(n=>Number(n.ward_id)===Number(ward.id));
      const ids=new Set(ns.map(n=>Number(n.id)));
      const count=reports.filter(r=>ids.has(Number(r.neighbourhood_id))).length;
      const obs=observations.filter(o=>ids.has(Number(o.neighbourhood_id))).length;
      return {...ward,report_count:count,observation_count:obs,neighbourhood_count:ns.length,avg_access:ns.length?Math.round(ns.reduce((s,n)=>s+Number(n.reporting_access),0)/ns.length):0};
    });
    return res.json({ok:true,wards:wardStats,neighbourhoods,reports,observations,candidates,clusters,missions,comparison:{baseline:baseEval,nagriklens:smartEval,inspection_budget:5},fairness,stats:{reports:reports.length,observations:observations.length,candidates:candidates.length,missions:missions.length,high_priority:candidates.filter(c=>c.priority==='High').length}});
  }catch(e){return res.status(500).json({ok:false,error:'Could not load dashboard data.',detail:String(e.message||e)});}
}