import { db } from 'hatchable';
export const access='public';
export const methods=['POST'];
export default async function(req,res){
  try{
    const b=req.body||{};
    if(String(b.website||'').trim()) return res.json({ok:true,message:'Thank you for your message.'});
    const name=String(b.name||'').trim().slice(0,100);
    const email=String(b.email||'').trim().toLowerCase().slice(0,254);
    const topic=String(b.topic||'General feedback').trim().slice(0,80);
    const message=String(b.message||'').trim().slice(0,3000);
    if(name.length<2) return res.status(400).json({ok:false,error:'Please enter your name.'});
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ok:false,error:'Please enter a valid email address.'});
    if(message.length<10) return res.status(400).json({ok:false,error:'Please write at least 10 characters.'});
    await db.query('INSERT INTO contact_messages (name,email,topic,message) VALUES ($1,$2,$3,$4)',[name,email,topic,message]);
    return res.status(201).json({ok:true,message:'Thank you. Your feedback has been received by the NagrikLens project.'});
  }catch(e){return res.status(500).json({ok:false,error:'We could not send your message right now. Please try again later.'});}
}