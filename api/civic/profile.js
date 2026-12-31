import { db } from 'hatchable';
import { getUser, requireUser, staffContext } from 'lib/civic.js';
export const access='public';
export const methods=['GET','POST'];
export default async function(req,res){
  try{
    const user=await getUser(req);
    if(req.method==='GET'){
      if(!user)return res.json({ok:true,signed_in:false,profile:null,roles:[]});
      const [{rows},roles]=await Promise.all([
        db.query('SELECT display_name,public_display_name,city,preferred_language,email_notifications,created_at,updated_at FROM app_profiles WHERE user_id=$1',[user.id]),
        staffContext(user.id)
      ]);
      return res.json({ok:true,signed_in:true,user:{id:user.id,email:user.email,name:user.name||null},profile:rows[0]||null,roles});
    }
    const current=await requireUser(req,res);if(!current)return;
    const b=req.body||{},displayName=String(b.display_name||'').trim().slice(0,100),city=String(b.city||'Pune').trim().slice(0,100);
    if(displayName.length<2)return res.status(400).json({ok:false,error:'Enter a display name of at least 2 characters.'});
    const lang=['en','hi','mr'].includes(String(b.preferred_language))?String(b.preferred_language):'en';
    const publicName=b.public_display_name===true,emailNotifications=b.email_notifications===true;
    const {rows}=await db.query(
      `INSERT INTO app_profiles(user_id,display_name,public_display_name,city,preferred_language,email_notifications)
       VALUES($1,$2,$3,$4,$5,$6)
       ON CONFLICT(user_id) DO UPDATE SET display_name=EXCLUDED.display_name,public_display_name=EXCLUDED.public_display_name,city=EXCLUDED.city,preferred_language=EXCLUDED.preferred_language,email_notifications=EXCLUDED.email_notifications,updated_at=now()
       RETURNING display_name,public_display_name,city,preferred_language,email_notifications,created_at,updated_at`,
      [current.id,displayName,publicName,city,lang,emailNotifications]
    );
    return res.json({ok:true,profile:rows[0]});
  }catch(e){return res.status(500).json({ok:false,error:'Could not load or save your profile.',detail:String(e.message||e)});}
}