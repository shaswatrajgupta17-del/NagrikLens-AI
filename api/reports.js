import { db, storage, ai } from 'hatchable';
import { randomUUID } from 'node:crypto';
import { tokenSimilarity, classifyCategory, distanceKm } from 'lib/intelligence.js';
export const access='public';
export const methods=['GET','POST'];
export default async function(req,res){
  try{
    if(req.method==='GET'){
      const {rows}=await db.query('SELECT r.*,w.name AS ward_name,n.name AS neighbourhood_name FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id ORDER BY r.created_at DESC LIMIT 100');
      return res.json({ok:true,reports:rows});
    }
    const body=req.body||{}, description=String(body.description||'').trim();
    const wardId=Number(body.ward_id), neighbourhoodId=Number(body.neighbourhood_id),channel=['Sahaaya app','WhatsApp','Helpline'].includes(String(body.channel))?String(body.channel):'Sahaaya app';
    const lat=Number(body.latitude),lng=Number(body.longitude);
    if(description.length<8)return res.status(400).json({ok:false,error:'Please describe the issue in at least 8 characters.'});
    if(!wardId||!neighbourhoodId||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180)return res.status(400).json({ok:false,error:'Choose a ward, neighbourhood and valid map location.'});
    const requestedCategory=String(body.category||'auto');
    let category=(requestedCategory==='auto'||requestedCategory==='Other'?classifyCategory(description):requestedCategory).slice(0,40);
    let photoKey=null, photoAnalysis=null;
    if(body.photo_data){
      const match=String(body.photo_data).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if(!match)return res.status(400).json({ok:false,error:'Photo must be a valid JPG, PNG or WebP image.'});
      const mime='image/'+match[1], bytes=Buffer.from(match[2],'base64');
      if(bytes.length>8*1024*1024)return res.status(413).json({ok:false,error:'Photo is too large. Please choose an image under 8 MB.'});
      try{
        const vision=await ai.fetch({provider:'openai',path:'/v1/chat/completions',body:{model:'gpt-4o-mini',temperature:0,response_format:{type:'json_object'},messages:[{role:'system',content:'You inspect citizen-submitted photos for civic maintenance triage. Only classify visible evidence. Never claim certainty beyond the image. Return JSON with category (one of Waste, Drainage, Road, Streetlight, Other), confidence (0 to 1), visible_evidence (short factual sentence), and safety_note (short note or empty string). Do not infer people identity or private details.'},{role:'user',content:[{type:'text',text:'Inspect this civic issue photo. Citizen description: '+description},{type:'image_url',image_url:{url:'data:'+mime+';base64,'+match[2],detail:'low'}}]}]},purpose:'civic-photo-triage',timeoutMs:45000});
        if(vision.ok){const vd=await vision.json();const raw=vd.choices?.[0]?.message?.content||'{}';const parsed=JSON.parse(raw);const allowed=['Waste','Drainage','Road','Streetlight','Other'];photoAnalysis={category:allowed.includes(parsed.category)?parsed.category:'Other',confidence:Math.max(0,Math.min(1,Number(parsed.confidence)||0)),visible_evidence:String(parsed.visible_evidence||'').slice(0,300),safety_note:String(parsed.safety_note||'').slice(0,180)};if(requestedCategory==='auto'||requestedCategory==='Other')category=photoAnalysis.category;}
        else console.error('Photo AI unavailable',vision.status,vision.error||'');
      }catch(aiError){console.error('Photo AI analysis failed',String(aiError.message||aiError));}
      photoKey='reports/'+Date.now()+'-'+randomUUID()+'.'+match[1];
      await storage.put(photoKey,bytes,mime);
    }
    const {rows:existing}=await db.query('SELECT description,category,latitude,longitude,report_code FROM reports WHERE neighbourhood_id=$1 ORDER BY created_at DESC LIMIT 80',[neighbourhoodId]);
    const duplicate=existing.find(x=>x.category===category&&tokenSimilarity(x.description,description)>=0.55&&distanceKm(lat,lng,Number(x.latitude),Number(x.longitude))<=0.25);
    const code='NL-'+String(Date.now()).slice(-8);
    const {rows}=await db.query('INSERT INTO reports (report_code,ward_id,neighbourhood_id,category,description,latitude,longitude,image_key,ai_image_category,ai_image_confidence,ai_image_note,channel) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *',[code,wardId,neighbourhoodId,category,description,lat,lng,photoKey,photoAnalysis?.category||null,photoAnalysis?.confidence??null,photoAnalysis?.visible_evidence||null,channel]);
    return res.status(201).json({ok:true,report:rows[0],photo_analysis:photoAnalysis,photo_analysis_status:photoKey?(photoAnalysis?'completed':'unavailable'):'not_provided',possible_duplicate:duplicate?{report_code:duplicate.report_code}:null,message:duplicate?'Report saved. A similar nearby report was found and flagged for review.':'Your report has been saved.'});
  }catch(e){return res.status(500).json({ok:false,error:'Could not save the report.',detail:String(e.message||e)});}
}