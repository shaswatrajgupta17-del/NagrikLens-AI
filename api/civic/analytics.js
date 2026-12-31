import { db } from 'hatchable';
export const access='public';
export const methods=['GET'];
export default async function(req,res){
 try{
  const from=req.query?.from?new Date(req.query.from):null,to=req.query?.to?new Date(req.query.to):null;
  const validFrom=from&&Number.isFinite(from.getTime())?from.toISOString():null,validTo=to&&Number.isFinite(to.getTime())?to.toISOString():null;
  const params=[validFrom,validTo];
  const filter="r.public_visible=TRUE AND ($1::timestamptz IS NULL OR r.created_at >= $1) AND ($2::timestamptz IS NULL OR r.created_at <= $2)";
  const [summary,categories,statuses,wards,monthly,service,participation]=await Promise.all([
   db.query(`SELECT count(*)::int AS total,
      count(*) FILTER(WHERE status NOT IN ('resolved','closed','rejected','duplicate'))::int AS open,
      count(*) FILTER(WHERE status='resolved')::int AS resolved,
      count(*) FILTER(WHERE status='reopened')::int AS reopened,
      count(*) FILTER(WHERE priority IN ('critical','high'))::int AS high_priority,
      count(DISTINCT ward_id)::int AS wards_reporting,
      COALESCE((SELECT count(*)::int FROM issue_supports s JOIN reports r2 ON r2.id=s.report_id WHERE r2.public_visible=TRUE AND ($1::timestamptz IS NULL OR r2.created_at >= $1) AND ($2::timestamptz IS NULL OR r2.created_at <= $2)),0) AS supports,
      COALESCE((SELECT count(*)::int FROM issue_rereports x JOIN reports r2 ON r2.id=x.report_id WHERE r2.public_visible=TRUE AND ($1::timestamptz IS NULL OR r2.created_at >= $1) AND ($2::timestamptz IS NULL OR r2.created_at <= $2)),0) AS rereports
     FROM reports r WHERE ${filter}`,params),
   db.query(`SELECT category,count(*)::int AS total FROM reports r WHERE ${filter} GROUP BY category ORDER BY total DESC`,params),
   db.query(`SELECT status,count(*)::int AS total FROM reports r WHERE ${filter} GROUP BY status ORDER BY total DESC`,params),
   db.query(`SELECT w.id,w.code,w.name,count(r.id)::int AS total,
      count(r.id) FILTER(WHERE r.status NOT IN ('resolved','closed','rejected','duplicate'))::int AS open,
      count(r.id) FILTER(WHERE r.status='resolved')::int AS resolved
     FROM wards w LEFT JOIN reports r ON r.ward_id=w.id AND r.public_visible=TRUE
      AND ($1::timestamptz IS NULL OR r.created_at >= $1) AND ($2::timestamptz IS NULL OR r.created_at <= $2)
     GROUP BY w.id ORDER BY total DESC,w.code`,params),
   db.query(`SELECT to_char(date_trunc('month',r.created_at),'YYYY-MM') AS month,count(*)::int AS total,
      count(*) FILTER(WHERE r.status='resolved')::int AS resolved
     FROM reports r WHERE ${filter}
     GROUP BY date_trunc('month',r.created_at) ORDER BY date_trunc('month',r.created_at)`,params),
   db.query(`SELECT
      count(*) FILTER(WHERE ack.created_at IS NOT NULL)::int AS acknowledged_count,
      round(avg(extract(epoch FROM (ack.created_at-r.created_at))/60)::numeric,1) AS average_acknowledgement_minutes,
      count(*) FILTER(WHERE resolved.created_at IS NOT NULL)::int AS resolved_count,
      round(avg(extract(epoch FROM (resolved.created_at-r.created_at))/60)::numeric,1) AS average_resolution_minutes
     FROM reports r
     LEFT JOIN LATERAL (SELECT created_at FROM request_status_history h WHERE h.report_id=r.id AND h.to_status IN ('acknowledged','assigned','in_progress') ORDER BY h.created_at LIMIT 1) ack ON TRUE
     LEFT JOIN LATERAL (SELECT created_at FROM request_status_history h WHERE h.report_id=r.id AND h.to_status IN ('resolved','closed') ORDER BY h.created_at LIMIT 1) resolved ON TRUE
     WHERE ${filter}`,params),
   db.query('SELECT count(*)::int AS missions_completed,COALESCE(sum(points_awarded),0)::int AS points_awarded FROM missions WHERE status IN (\'verified_issue\',\'not_found\',\'needs_review\')')
  ]);
  const t=summary.rows[0],s=service.rows[0];
  const resolutionRate=t.total?Number((t.resolved/t.total*100).toFixed(1)):0,reopenRate=t.total?Number((t.reopened/t.total*100).toFixed(1)):0;
  return res.json({ok:true,period:{from:validFrom,to:validTo},summary:{...t,resolution_rate_percent:resolutionRate,reopen_rate_percent:reopenRate},by_category:categories.rows,by_status:statuses.rows,by_ward:wards.rows,monthly:monthly.rows,service_performance:s,community:{...participation.rows[0]},data_note:'Aggregates cover publicly visible NagrikLens records only. This is project data, not verified PMC operational reporting. Synthetic or demonstration records must be labelled separately.'});
 }catch(e){return res.status(500).json({ok:false,error:'Could not calculate civic analytics.',detail:String(e.message||e)});}
}