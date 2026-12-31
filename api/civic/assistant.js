import { db, ai } from 'hatchable';
import { requireStaff } from 'lib/civic.js';
export const access='user';
export const methods=['POST'];
export default async function(req,res){
 try{
  const ctx=await requireStaff(req,res);if(!ctx)return;
  const {user,roles}=ctx,b=req.body||{},question=String(b.question||'').trim();
  if(question.length<4||question.length>2000)return res.status(400).json({ok:false,error:'Ask a question between 4 and 2,000 characters.'});
  const admin=roles.some(r=>r.role==='municipal_admin'),deptIds=[...new Set(roles.map(r=>r.department_id).filter(Boolean).map(Number))],wardIds=[...new Set(roles.map(r=>r.ward_id).filter(Boolean).map(Number))];
  const params=[admin,wardIds,deptIds,user.id];
  const [summary,categories,overdue]=await Promise.all([
   db.query(`SELECT count(*)::int AS total,
     count(*) FILTER(WHERE r.status NOT IN ('resolved','closed','rejected','duplicate'))::int AS open,
     count(*) FILTER(WHERE r.status='resolved')::int AS resolved,
     count(*) FILTER(WHERE r.status='reopened')::int AS reopened
    FROM reports r LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments a WHERE a.report_id=r.id AND a.active=TRUE ORDER BY a.created_at DESC LIMIT 1)x ON TRUE
    WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR x.department_id=ANY($3::bigint[]) OR x.assigned_user_id=$4)`,params),
   db.query(`SELECT r.category,count(*)::int AS requests FROM reports r LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments a WHERE a.report_id=r.id AND a.active=TRUE ORDER BY a.created_at DESC LIMIT 1)x ON TRUE
    WHERE ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR x.department_id=ANY($3::bigint[]) OR x.assigned_user_id=$4)
    GROUP BY r.category ORDER BY requests DESC LIMIT 10`,params),
   db.query(`SELECT count(*)::int AS overdue FROM reports r
    LEFT JOIN LATERAL(SELECT department_id,assigned_user_id FROM request_assignments a WHERE a.report_id=r.id AND a.active=TRUE ORDER BY a.created_at DESC LIMIT 1)x ON TRUE
    JOIN LATERAL(SELECT resolution_minutes FROM sla_policies p WHERE p.active=TRUE AND (p.category IS NULL OR p.category=r.category) ORDER BY (p.category IS NOT NULL) DESC LIMIT 1)p ON TRUE
    WHERE r.status NOT IN ('resolved','closed','rejected','duplicate') AND now()>r.created_at+p.resolution_minutes*INTERVAL '1 minute'
    AND ($1::boolean OR r.ward_id=ANY($2::bigint[]) OR x.department_id=ANY($3::bigint[]) OR x.assigned_user_id=$4)`,params)
  ]);
  const context={scope:admin?'all municipal records':{ward_ids:wardIds,department_ids:deptIds},summary:summary.rows[0],requests_by_category:categories.rows,overdue_configured_sla:overdue.rows[0].overdue};
  const result=await ai.generateText({
   purpose:'nagriklens-civic-operations-assistant',model:'gpt-mini',userId:user.id,maxTokens:900,
   system:'You are NagrikLens Civic Operations Assistant. Answer only from the supplied aggregate, permission-scoped data. Never invent records, officials, policy, SLA targets or municipal integrations. If the data does not answer the question, say what is missing. Do not reveal individual resident data. Be concise and explain uncertainty.',
   prompt:'Question: '+question+'\n\nAuthorised aggregate context (JSON): '+JSON.stringify(context)
  });
  return res.json({ok:true,answer:result.text,context,usage:result.usage||null});
 }catch(e){return res.status(503).json({ok:false,error:'The civic assistant is currently unavailable. Check AI provider setup and try again.',detail:String(e.message||e)});}
}