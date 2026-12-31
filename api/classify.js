import { classifyReport } from 'lib/round2.js';
export const access='public';
export const methods=['POST'];
export default async function(req,res){
 try{const text=String(req.body?.text||'').trim();if(text.length<5||text.length>500)return res.status(400).json({ok:false,error:'Enter an issue description between 5 and 500 characters.'});return res.json({ok:true,suggestion:classifyReport(text),requires_human_approval:true})}
 catch(e){return res.status(400).json({ok:false,error:e.message||'Could not classify this report.'})}
}