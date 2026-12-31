import { scanSlaAndEscalate } from 'lib/civic-sla.js';
export const access='scheduler';
export const methods=['POST'];
export default async function(req,res){
 try{
  const result=await scanSlaAndEscalate(null);
  return res.json({ok:true,...result,source:'hourly scheduler'});
 }catch(e){
  console.error('Scheduled SLA scan failed',String(e.message||e));
  return res.status(500).json({ok:false,error:'Scheduled SLA scan failed.'});
 }
}
