import { db } from 'hatchable';
export const access='admin';
export const methods=['GET','POST'];
export default async function(req,res){
 try{
  if(req.method==='GET'){
   const {rows}=await db.query('SELECT provider,status,public_config,last_checked_at,updated_at FROM integration_registry ORDER BY provider');
   const required=['email','whatsapp','helpline','pmc_api','geocoding'];
   const by=new Map(rows.map(x=>[x.provider,x]));
   return res.json({ok:true,integrations:required.map(provider=>by.get(provider)||{provider,status:'not_connected',public_config:{}}),note:'Credentials are never stored in this table. Configure provider secrets in Hatchable Setup or the provider console.'});
  }
  const b=req.body||{},provider=String(b.provider||'').toLowerCase(),status=String(b.status||'');
  if(!['email','whatsapp','helpline','pmc_api','geocoding'].includes(provider))return res.status(400).json({ok:false,error:'Unknown integration.'});
  if(status==='connected')return res.status(400).json({ok:false,error:'A connection can be marked connected only after a real credential and end-to-end verification. Use configured_unverified until tested.'});
  if(!['not_connected','configuration_required','configured_unverified','error'].includes(status))return res.status(400).json({ok:false,error:'Invalid integration state.'});
  const publicConfig={};for(const k of ['account_label','endpoint_label','sender_label','notes'])if(b[k])publicConfig[k]=String(b[k]).slice(0,200);
  const {rows}=await db.query(`INSERT INTO integration_registry(provider,status,public_config,last_checked_at) VALUES($1,$2,$3::jsonb,now())
    ON CONFLICT(provider) DO UPDATE SET status=EXCLUDED.status,public_config=EXCLUDED.public_config,last_checked_at=now(),updated_at=now() RETURNING provider,status,public_config,last_checked_at`,[provider,status,JSON.stringify(publicConfig)]);
  return res.json({ok:true,integration:rows[0]});
 }catch(e){return res.status(500).json({ok:false,error:'Could not update integration status.'});}
}