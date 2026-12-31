export function distanceKm(aLat,aLng,bLat,bLng){
  const rad=x=>x*Math.PI/180, dLat=rad(bLat-aLat), dLng=rad(bLng-aLng);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dLng/2)**2;
  return 6371*2*Math.atan2(Math.sqrt(h),Math.sqrt(1-h));
}
export function classifyCategory(text){
  const s=String(text||'').toLowerCase();
  const rules=[['Waste',['garbage','waste','rubbish','trash','bin','litter']],['Drainage',['drain','waterlogging','flood','sewer','water collecting']],['Road',['road','pothole','footpath','pavement','street surface']],['Streetlight',['streetlight','street light','lamp','lighting','dark lane']]];
  for(const [category,words] of rules) if(words.some(w=>s.includes(w))) return category;
  return 'Other';
}
export function tokenSimilarity(a,b){
  const words=s=>new Set(String(s||'').toLowerCase().replace(/[^a-z0-9 ]/g,' ').split(/\s+/).filter(w=>w.length>2));
  const A=words(a),B=words(b); if(!A.size||!B.size)return 0;
  let common=0; for(const w of A)if(B.has(w))common++;
  return common/(A.size+B.size-common);
}
export function buildCandidates(observations,neighbourhoods,reports){
  const reportCounts=new Map(); for(const r of reports)reportCounts.set(Number(r.neighbourhood_id),(reportCounts.get(Number(r.neighbourhood_id))||0)+1);
  const maxReports=Math.max(1,...neighbourhoods.map(n=>reportCounts.get(Number(n.id))||0));
  return observations.map(o=>{
    const n=neighbourhoods.find(x=>Number(x.id)===Number(o.neighbourhood_id));
    const count=reportCounts.get(Number(o.neighbourhood_id))||0;
    const access=Number(n?.reporting_access??50);
    const lowReporting=(100-access)/100;
    const reportGap=1-(count/maxReports);
    const severity=Number(o.severity||3)/5;
    const reliability=Number(o.reliability||0.5);
    const recency=Math.max(0,1-(Date.now()-new Date(o.observed_at).getTime())/(30*86400000));
    const score=Math.round(100*(0.34*reliability+0.24*severity+0.24*lowReporting+0.12*reportGap+0.06*recency));
    const reasons=[];
    if(reliability>=0.8)reasons.push('Strong independent evidence');
    if(access<45)reasons.push('Lower digital reporting access');
    if(count<=2)reasons.push('Few citizen reports in this area');
    if(severity>=4)reasons.push('Potentially high-severity issue');
    return {key:'OBS-'+o.id,observation_id:o.id,ward_id:Number(o.ward_id),neighbourhood_id:Number(o.neighbourhood_id),ward_name:o.ward_name,neighbourhood_name:o.neighbourhood_name,category:o.category,note:o.note,latitude:Number(o.latitude),longitude:Number(o.longitude),source_type:o.source_type,score,priority:score>=78?'High':score>=62?'Medium':'Review',status:'Needs inspection',report_count:count,reasons};
  }).sort((a,b)=>b.score-a.score);
}
export function reportsOnlyRanking(neighbourhoods,reports){
  const counts=new Map(); for(const r of reports)counts.set(Number(r.neighbourhood_id),(counts.get(Number(r.neighbourhood_id))||0)+1);
  return neighbourhoods.map(n=>({neighbourhood_id:Number(n.id),ward_name:n.ward_name,neighbourhood_name:n.name,report_count:counts.get(Number(n.id))||0})).sort((a,b)=>b.report_count-a.report_count);
}
export function spatialClusters(points,epsKm=0.22,minPts=2){
  const byCategory=new Map();
  for(const p of points){const key=String(p.category||'Other');if(!byCategory.has(key))byCategory.set(key,[]);byCategory.get(key).push(p);}
  const clusters=[];
  for(const [category,items] of byCategory){
    const visited=new Set(),assigned=new Set();
    const neighbours=i=>items.map((p,j)=>({p,j})).filter(x=>distanceKm(Number(items[i].latitude),Number(items[i].longitude),Number(x.p.latitude),Number(x.p.longitude))<=epsKm).map(x=>x.j);
    for(let i=0;i<items.length;i++){
      if(visited.has(i))continue;visited.add(i);const near=neighbours(i);if(near.length<minPts)continue;
      const group=[i],queue=near.slice(),queued=new Set(near);assigned.add(i);
      while(queue.length){const j=queue.shift();if(!visited.has(j)){visited.add(j);const next=neighbours(j);if(next.length>=minPts)for(const n of next)if(!queued.has(n)){queued.add(n);queue.push(n);}}
        if(!assigned.has(j)){assigned.add(j);group.push(j);}}
      if(group.length>=minPts){const lat=group.reduce((s,j)=>s+Number(items[j].latitude),0)/group.length;const lng=group.reduce((s,j)=>s+Number(items[j].longitude),0)/group.length;clusters.push({key:category+'-'+clusters.length,category,count:group.length,latitude:lat,longitude:lng,radius_m:Math.round(epsKm*1000),source_types:[...new Set(group.map(j=>items[j].source_type||'citizen report'))]});}
    }
  }
  return clusters;
}
export function coverageAwareRank(candidates){
  const sorted=[...candidates].sort((a,b)=>b.score-a.score),first=[],later=[],seen=new Set();
  for(const c of sorted){const id=Number(c.neighbourhood_id);if(!seen.has(id)){seen.add(id);first.push(c);}else later.push(c);}
  return [...first,...later];
}
export function evaluateAtK(candidates,truth,k=5){
  const top=candidates.slice(0,k), matched=new Set();
  for(const c of top){
    const hit=truth.find(t=>t.category===c.category&&distanceKm(c.latitude,c.longitude,Number(t.latitude),Number(t.longitude))<=0.25);
    if(hit)matched.add(hit.issue_key);
  }
  const total=truth.length, found=matched.size;
  const neighbourhoodsTotal=new Set(truth.map(t=>Number(t.neighbourhood_id))).size;
  const neighbourhoodsRepresented=new Set(top.map(c=>Number(c.neighbourhood_id))).size;
  return {k,found,total,recall:total?found/total:0,precision:top.length?found/top.length:0,neighbourhoods_represented:neighbourhoodsRepresented,neighbourhoods_total:neighbourhoodsTotal,neighbourhood_coverage:neighbourhoodsTotal?neighbourhoodsRepresented/neighbourhoodsTotal:0};
}
export function evaluateNeighbourhoodsAtK(candidates,truth,neighbourhoods,k=5){
  const top=candidates.slice(0,k);
  const rows=neighbourhoods.map(n=>{
    const actual=truth.filter(t=>Number(t.neighbourhood_id)===Number(n.id));
    const matched=new Set();
    for(const c of top){
      if(Number(c.neighbourhood_id)!==Number(n.id))continue;
      const hit=actual.find(t=>t.category===c.category&&distanceKm(c.latitude,c.longitude,Number(t.latitude),Number(t.longitude))<=0.25);
      if(hit)matched.add(hit.issue_key);
    }
    return {neighbourhood_id:Number(n.id),neighbourhood_name:n.name,ward_name:n.ward_name,known_issues:actual.length,found:matched.size,recall:actual.length?matched.size/actual.length:0};
  }).filter(x=>x.known_issues>0);
  const values=rows.map(x=>x.recall);
  return {rows,disparity:values.length?Math.max(...values)-Math.min(...values):0};
}