import { db, storage, ai, auth } from 'hatchable';
import { randomUUID } from 'node:crypto';
import { tokenSimilarity, classifyCategory, distanceKm } from 'lib/intelligence.js';
import { routeReport, notifyUser, audit, matchesImageMagic, matchesVideoMagic } from 'lib/civic.js';

export const access='public';
export const methods=['GET','POST'];
const CATEGORIES=['Waste','Drainage','Road','Streetlight','Other'];
const CHANNELS=['Sahaaya app','WhatsApp','Helpline'];

export default async function(req,res){
  try{
    if(req.method==='GET'){
      const {rows}=await db.query('SELECT r.id,r.report_code,r.ward_id,r.neighbourhood_id,r.category,r.description,r.latitude,r.longitude,r.status,r.priority,r.severity,r.merged_into_report_id,r.created_at,r.ai_image_category,r.ai_image_confidence,r.ai_image_note,r.channel,r.title,r.subcategory,r.address,r.landmark,r.anonymous_public,r.public_visible,r.updated_at,w.name AS ward_name,n.name AS neighbourhood_name FROM reports r JOIN wards w ON w.id=r.ward_id JOIN neighbourhoods n ON n.id=r.neighbourhood_id WHERE r.public_visible=TRUE ORDER BY r.created_at DESC LIMIT 100');
      return res.json({ok:true,reports:rows});
    }

    const body=req.body||{}, description=String(body.description||'').trim();
    const signedUser=await auth.getUser(req);
    const title=String(body.title||description.slice(0,100)).trim().slice(0,160);
    const subcategory=String(body.subcategory||'').trim().slice(0,100);
    const address=String(body.address||'').trim().slice(0,250)||null;
    const landmark=String(body.landmark||'').trim().slice(0,200)||null;
    const anonymousPublic=body.anonymous_public===true;
    const severity=Math.min(5,Math.max(1,Number(body.severity)||3));
    const wardId=Number(body.ward_id), neighbourhoodId=Number(body.neighbourhood_id);
    const channel=CHANNELS.includes(String(body.channel))?String(body.channel):'Sahaaya app';
    const lat=Number(body.latitude),lng=Number(body.longitude);

    if(description.length<8||description.length>500)return res.status(400).json({ok:false,error:'Please describe the issue in 8 to 500 characters.'});
    if(!Number.isInteger(wardId)||wardId<=0||!Number.isInteger(neighbourhoodId)||neighbourhoodId<=0||!Number.isFinite(lat)||!Number.isFinite(lng)||lat<-90||lat>90||lng<-180||lng>180){
      return res.status(400).json({ok:false,error:'Choose a ward, neighbourhood and valid map location.'});
    }

    const {rows:validArea}=await db.query('SELECT id FROM neighbourhoods WHERE id=$1 AND ward_id=$2',[neighbourhoodId,wardId]);
    if(!validArea.length)return res.status(400).json({ok:false,error:'The selected neighbourhood does not belong to the selected ward.'});
    const piiPattern=/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}|(\\+?\\d[\\d\\s().-]{7,}\\d)/i;
    if(piiPattern.test(description)||piiPattern.test(title))return res.status(400).json({ok:false,error:'Remove personal email addresses or phone numbers from the public issue description. This form does not collect private contact details.'});
    const requestedCategory=String(body.category||'auto').trim().slice(0,80);
    if(requestedCategory!=='auto'&&!CATEGORIES.includes(requestedCategory)){
      const {rows:custom}=await db.query('SELECT id FROM app_categories WHERE name=$1 AND active=TRUE LIMIT 1',[requestedCategory]);
      if(!custom.length)return res.status(400).json({ok:false,error:'Choose a configured civic issue category.'});
    }
    let category=(requestedCategory==='auto'||requestedCategory==='Other'?classifyCategory(description):requestedCategory).slice(0,80);
    if(subcategory){const {rows:validSub}=await db.query('SELECT id FROM app_categories WHERE name=$1 AND subcategory=$2 AND active=TRUE LIMIT 1',[category,subcategory]);if(!validSub.length)return res.status(400).json({ok:false,error:'Choose a configured subcategory for '+category+'.'});}

    let photoKey=null,photoBytes=0,videoKey=null,videoBytes=0,photoAnalysis=null,photoAnalysisStatus='not_provided';
    if(body.photo_data){
      const match=String(body.photo_data).match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if(!match)return res.status(400).json({ok:false,error:'Photo must be a valid JPG, PNG or WebP image.'});
      const mime='image/'+match[1],bytes=Buffer.from(match[2],'base64');
      if(!bytes.length)return res.status(400).json({ok:false,error:'The selected photo is empty.'});
      if(!matchesImageMagic(bytes,mime))return res.status(415).json({ok:false,error:'The selected file does not match its declared image format.'});
      if(bytes.length>8*1024*1024)return res.status(413).json({ok:false,error:'Photo is too large. Please choose an image under 8 MB.'});
      photoBytes=bytes.length;

      photoAnalysisStatus='unavailable';
      try{
        const vision=await ai.fetch({
          provider:'openai',
          path:'/v1/chat/completions',
          body:{
            model:'gpt-4o-mini',
            temperature:0,
            response_format:{type:'json_object'},
            messages:[
              {role:'system',content:'You inspect citizen-submitted photos for civic maintenance triage. Only classify visible evidence. Never claim certainty beyond the image. Return JSON with category (one of Waste, Drainage, Road, Streetlight, Other), confidence (0 to 1), visible_evidence (short factual sentence), and safety_note (short note or empty string). Do not infer people identity or private details.'},
              {role:'user',content:[{type:'text',text:'Inspect this civic issue photo. Citizen description: '+description},{type:'image_url',image_url:{url:'data:'+mime+';base64,'+match[2],detail:'low'}}]}
            ]
          },
          purpose:'civic-photo-triage',
          timeoutMs:45000
        });
        if(vision.ok){
          const vd=await vision.json();
          const raw=vd.choices?.[0]?.message?.content||'{}';
          const parsed=JSON.parse(raw);
          photoAnalysis={category:CATEGORIES.includes(parsed.category)?parsed.category:'Other',confidence:Math.max(0,Math.min(1,Number(parsed.confidence)||0)),visible_evidence:String(parsed.visible_evidence||'').slice(0,300),safety_note:String(parsed.safety_note||'').slice(0,180)};
          photoAnalysisStatus='completed';
          if(requestedCategory==='auto'||requestedCategory==='Other')category=photoAnalysis.category;
        }else{
          photoAnalysisStatus=vision.status===412||vision.hint==='setup_required'?'setup_required':'unavailable';
          console.error('Photo AI unavailable',{status:vision.status,error:vision.error||''});
        }
      }catch(aiError){
        const message=String(aiError.message||aiError);
        photoAnalysisStatus=/setup|required|no .*key|provider key/i.test(message)?'setup_required':'unavailable';
        console.error('Photo AI analysis failed',message);
      }

      photoKey='reports/'+Date.now()+'-'+randomUUID()+'.'+match[1];
      await storage.put(photoKey,bytes,mime);
    }

    if(body.video_data){
      const raw=String(body.video_data),comma=raw.indexOf(','),header=comma>0?raw.slice(0,comma):'',mime=header.startsWith('data:')?header.slice(5).split(';')[0]:'';
      if(!['video/mp4','video/webm'].includes(mime)||!header.endsWith(';base64'))return res.status(400).json({ok:false,error:'Video must be MP4 or WebM.'});
      const bytes=Buffer.from(raw.slice(comma+1),'base64');
      if(!matchesVideoMagic(bytes,mime))return res.status(415).json({ok:false,error:'The selected file does not match its declared video format.'});
      if(!bytes.length||bytes.length>8*1024*1024)return res.status(413).json({ok:false,error:'Video evidence must be under 8 MB.'});
      videoBytes=bytes.length;const ext=mime==='video/mp4'?'mp4':'webm';videoKey='reports/videos/'+Date.now()+'-'+randomUUID()+'.'+ext;await storage.put(videoKey,bytes,mime);
    }

    const {rows:existing}=await db.query("SELECT description,category,latitude,longitude,report_code,created_at FROM reports WHERE created_at>=now()-INTERVAL '7 days' ORDER BY created_at DESC LIMIT 500");
    const duplicate=existing.find(x=>{
      const age=Date.now()-Date.parse(x.created_at);
      return x.category===category&&Number.isFinite(age)&&age>=0&&age<=7*86400000
        &&tokenSimilarity(x.description,description)>=0.25
        &&distanceKm(lat,lng,Number(x.latitude),Number(x.longitude))<=0.25;
    });

    const code='NL-'+String(Date.now()).slice(-8)+'-'+randomUUID().slice(0,6).toUpperCase();
    const {rows}=await db.query('INSERT INTO reports (report_code,ward_id,neighbourhood_id,category,description,latitude,longitude,image_key,ai_image_category,ai_image_confidence,ai_image_note,channel,title,subcategory,address,landmark,user_id,anonymous_public,severity) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *',[code,wardId,neighbourhoodId,category,description,lat,lng,photoKey,photoAnalysis?.category||null,photoAnalysis?.confidence??null,photoAnalysis?.visible_evidence||null,channel,title,subcategory,address,landmark,signedUser?.id||null,anonymousPublic,severity]);
    const saved=rows[0];
    await db.query('INSERT INTO request_status_history(report_id,to_status,note,public_update,actor_user_id,actor_role) VALUES($1,$2,$3,TRUE,$4,$5)',[saved.id,'received','Report received by NagrikLens.',signedUser?.id||null,signedUser?'citizen':'anonymous']);
    if(photoKey)await db.query('INSERT INTO issue_media(report_id,media_type,storage_key,mime_type,size_bytes,caption,public_visible) VALUES($1,\'image\',$2,$3,$4,$5,TRUE)',[saved.id,photoKey,'image/'+photoKey.split('.').pop(),photoBytes,'Citizen-submitted issue photograph']);
    if(videoKey)await db.query('INSERT INTO issue_media(report_id,media_type,storage_key,mime_type,size_bytes,caption,public_visible) VALUES($1,\'video\',$2,$3,$4,$5,TRUE)',[saved.id,videoKey,videoKey.endsWith('.mp4')?'video/mp4':'video/webm',videoBytes,'Citizen-submitted issue video']);
    if(signedUser)await notifyUser(signedUser.id,'Report received','Your request '+code+' has been received.','received','/platform.html#my-requests');
    const automaticAssignment=await routeReport(saved,'system');
    await audit(signedUser?.id||null,'submit_civic_report','report',saved.id,{report_code:code,category,ward_id:wardId,anonymous_public:anonymousPublic});
    return res.status(201).json({
      ok:true,report:rows[0],photo_analysis:photoAnalysis,photo_analysis_status:photoAnalysisStatus,
      possible_duplicate:duplicate?{report_code:duplicate.report_code}:null,
      message:duplicate?'Report saved. A similar report within 250 metres was found and flagged for review.':'Your report has been saved.'
    });
  }catch(e){
    return res.status(500).json({ok:false,error:'Could not save the report.',detail:String(e.message||e)});
  }
}
