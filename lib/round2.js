const TRAINING = [
['overflowing garbage pile near market loading lane','Waste'],['missed waste pickup trash left on street','Waste'],['open rubbish bags beside bus stop','Waste'],['garbage bin overflowing after market closed','Waste'],['debris blocking footpath with solid waste','Waste'],['dumped waste near public market entrance','Waste'],['storm drain clogged with silt and plastic','Drainage'],['drain overflowing after heavy rain at crossing','Drainage'],['blocked drainage inlet water backing up','Drainage'],['open drain choked near school gate','Drainage'],['sewer overflowing onto road','Drainage'],['rainwater cannot flow through drain','Drainage'],['large pothole on road near bus shelter','Road'],['broken road surface and loose asphalt','Road'],['pavement cracked and unsafe for pedestrians','Road'],['deep pothole formed after rain','Road'],['footpath tiles broken outside market','Road'],['uneven pavement causing trip hazard','Road'],['waterlogging on street after rainfall','Drainage'],['standing water collecting at low point','Drainage'],['stagnant water remains near bus stop','Drainage'],['puddle is not draining','Drainage'],['streetlight not working at junction','Streetlight'],['dark patch because lamp post is broken','Streetlight'],['street lamp flickers and goes off at night','Streetlight'],['road remains unlit after light failed','Streetlight'],['broken street light near park gate','Streetlight'],['lamp post has no power and lane is dark','Streetlight']
];
const tokenize=s=>String(s||'').toLowerCase().match(/[a-z0-9]{2,}/g)||[];
const vocab=[...new Set(TRAINING.flatMap(x=>tokenize(x[0])))].sort();
const docs=TRAINING.map(x=>new Set(tokenize(x[0])));
const idf=vocab.map(w=>Math.log(1+TRAINING.length/(1+docs.filter(d=>d.has(w)).length)));
const classes=[...new Set(TRAINING.map(x=>x[1]))].sort();
const vectors=TRAINING.map((x,i)=>{const counts={};tokenize(x[0]).forEach(w=>counts[w]=(counts[w]||0)+1);const raw=vocab.map((w,j)=>(counts[w]||0)*idf[j]);const norm=Math.sqrt(raw.reduce((s,v)=>s+v*v,0))||1;return raw.map(v=>v/norm)});
const weights=classes.map(()=>vocab.map(()=>0)),bias=classes.map(()=>0);
const softmax=z=>{const m=Math.max(...z),e=z.map(v=>Math.exp(v-m)),s=e.reduce((a,b)=>a+b,0);return e.map(v=>v/s)};
for(let epoch=0;epoch<240;epoch++){const grad=classes.map(()=>vocab.map(()=>0)),gb=classes.map(()=>0);for(let i=0;i<TRAINING.length;i++){const scores=classes.map((_,c)=>bias[c]+weights[c].reduce((s,w,j)=>s+w*vectors[i][j],0));const probs=softmax(scores);classes.forEach((cl,c)=>{const err=probs[c]-(TRAINING[i][1]===cl?1:0);gb[c]+=err;vocab.forEach((_,j)=>grad[c][j]+=err*vectors[i][j])})}const rate=.22/TRAINING.length;classes.forEach((_,c)=>{bias[c]-=rate*gb[c];vocab.forEach((_,j)=>weights[c][j]-=rate*(grad[c][j]+.012*weights[c][j]))})}
export function classifyReport(text){const words=tokenize(text);if(words.length<2)throw new Error('Please describe the issue in a little more detail.');const counts={};words.forEach(w=>counts[w]=(counts[w]||0)+1);const raw=vocab.map((w,j)=>(counts[w]||0)*idf[j]),norm=Math.sqrt(raw.reduce((s,v)=>s+v*v,0))||1,vec=raw.map(v=>v/norm);const probs=softmax(classes.map((_,c)=>bias[c]+weights[c].reduce((s,w,j)=>s+w*vec[j],0)));const ranked=classes.map((category,i)=>({category,confidence:probs[i]})).sort((a,b)=>b.confidence-a.confidence);return {category:ranked[0].category,confidence:Number(ranked[0].confidence.toFixed(4)),alternatives:ranked.slice(1,3).map(x=>({...x,confidence:Number(x.confidence.toFixed(4))})),model:'TF-IDF + Logistic Regression (in-project JavaScript implementation)',trainingNote:'Trained on a small synthetic phrase set. Confidence is uncalibrated; a human must approve the category.'}}
export function jaccardText(a,b){const A=new Set(tokenize(a).filter(w=>w.length>2)),B=new Set(tokenize(b).filter(w=>w.length>2));const union=new Set([...A,...B]);return union.size?[...A].filter(w=>B.has(w)).length/union.size:0}
function duplicateDistanceKm(a,b){
 const rad=x=>x*Math.PI/180,lat1=rad(Number(a.latitude)),lat2=rad(Number(b.latitude)),dLat=lat2-lat1,dLng=rad(Number(b.longitude)-Number(a.longitude));
 const h=Math.sin(dLat/2)**2+Math.cos(lat1)*Math.cos(lat2)*Math.sin(dLng/2)**2;
 return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
export function findDuplicateGroups(reports,{maxDistanceKm=0.25,maxAgeDays=7,minTextSimilarity=0.25}={}){
 const remaining=new Map(reports.map(r=>[String(r.id),r])),groups=[];
 while(remaining.size){
  const [seedId,seed]=remaining.entries().next().value;
  remaining.delete(seedId);
  const members=[seed],memberIds=[seedId];
  let strongest=0,changed=true;
  while(changed){
   changed=false;
   for(const [candidateId,candidate] of [...remaining]){
    const candidateTime=Date.parse(candidate.created_at);
    if(!Number.isFinite(candidateTime)||candidate.category!==seed.category)continue;
    const closeToAll=members.every(member=>{
     const memberTime=Date.parse(member.created_at);
     return Number.isFinite(memberTime)
      &&Math.abs(candidateTime-memberTime)<=maxAgeDays*86400000
      &&duplicateDistanceKm(candidate,member)<=maxDistanceKm;
    });
    if(!closeToAll)continue;
    const similarity=Math.max(...members.map(member=>jaccardText(member.description,candidate.description)));
    if(similarity<minTextSimilarity)continue;
    members.push(candidate);memberIds.push(candidateId);remaining.delete(candidateId);
    strongest=Math.max(strongest,similarity);changed=true;
   }
  }
  const rows=members.slice().sort((a,b)=>String(a.report_code||a.id).localeCompare(String(b.report_code||b.id)));
  groups.push({key:memberIds.sort().join('-'),reports:rows,isDuplicate:rows.length>1,similarity:Number(strongest.toFixed(4))});
 }
 return groups.sort((a,b)=>Number(b.isDuplicate)-Number(a.isDuplicate)||b.reports.length-a.reports.length);
}
