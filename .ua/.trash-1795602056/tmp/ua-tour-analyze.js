#!/usr/bin/env node
import fs from 'node:fs';
try {
  const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const output = process.argv[3];
  const { nodes = [], edges = [], layers = [] } = input;
  const ids = new Set(nodes.map(n => n.id));
  const fanIn = new Map(nodes.map(n => [n.id, 0]));
  const fanOut = new Map(nodes.map(n => [n.id, 0]));
  for (const e of edges) if (ids.has(e.source) && ids.has(e.target)) {
    fanOut.set(e.source, fanOut.get(e.source) + 1);
    fanIn.set(e.target, fanIn.get(e.target) + 1);
  }
  const rank = (map, key) => [...map].sort((a,b) => b[1]-a[1] || a[0].localeCompare(b[0])).slice(0,20).map(([id,count]) => ({id,[key]:count,name:nodes.find(n=>n.id===id)?.name}));
  const paths = n => n.filePath || n.id.replace(/^[^:]+:/, '').split(':')[0];
  const code = nodes.filter(n => n.type === 'file');
  const totalCode = code.length;
  const sortedOut = [...fanOut.values()].sort((a,b)=>a-b);
  const sortedIn = [...fanIn.values()].sort((a,b)=>a-b);
  const p10 = sortedOut[Math.floor(sortedOut.length*.9)] || 0;
  const p25in = sortedIn[Math.floor(sortedIn.length*.25)] || 0;
  const entries = [];
  for (const n of nodes) {
    const p=paths(n), base=p.split('/').pop(); let score=0;
    if (n.type==='file') {
      if (/^(index\.(ts|js)|main\.(ts|js|go|py|rs|c|cpp)|app\.(ts|js)|server\.(ts|js)|mod\.rs|manage\.py|wsgi\.py|asgi\.py|run\.py|__main__\.py|Application\.java|Main\.java|Program\.cs|config\.ru|index\.php|App\.swift|Application\.kt)$/i.test(base)) score+=3;
      if (p.split('/').length<=2) score+=1;
      if ((fanOut.get(n.id)||0)>=p10 && p10>0) score+=1;
      if ((fanIn.get(n.id)||0)<=p25in) score+=1;
    } else if (n.type==='document') {
      if (base.toLowerCase()==='readme.md' && p.split('/').length===1) score+=5;
      else if (/\.md$/i.test(base) && p.split('/').length===1) score+=2;
    }
    if (score>0) entries.push({id:n.id,score,name:n.name,summary:n.summary,type:n.type});
  }
  entries.sort((a,b)=>b.score-a.score || a.id.localeCompare(b.id));
  const start=entries.find(e=>e.type==='file')?.id;
  const adj=new Map(nodes.map(n=>[n.id,[]]));
  for(const e of edges) if(['imports','calls'].includes(e.type)&&ids.has(e.source)&&ids.has(e.target)) adj.get(e.source).push(e.target);
  const depthMap={}; const order=[];
  if(start){const q=[start];depthMap[start]=0;for(let i=0;i<q.length;i++){const id=q[i];order.push(id);for(const t of adj.get(id)||[])if(depthMap[t]===undefined){depthMap[t]=depthMap[id]+1;q.push(t);}}}
  const byDepth={}; for(const id of order)(byDepth[depthMap[id]]??=[]).push(id);
  const nonCodeFiles={documentation:[],infrastructure:[],data:[],config:[]};
  const push=(arr,n)=>arr.push({id:n.id,name:n.name,type:n.type,summary:n.summary});
  for(const n of nodes){if(n.type==='document')push(nonCodeFiles.documentation,n);if(['service','pipeline','resource'].includes(n.type))push(nonCodeFiles.infrastructure,n);if(['table','schema','endpoint'].includes(n.type))push(nonCodeFiles.data,n);if(n.type==='config')push(nonCodeFiles.config,n);}
  const rel=new Set(edges.filter(e=>['imports','calls'].includes(e.type)).map(e=>`${e.source}\0${e.target}`));
  const clusters=[]; const seen=new Set();
  for(const a of nodes){for(const b of nodes){if(a.id>=b.id)continue;const key=`${a.id}\0${b.id}`;if(seen.has(key))continue;const mutual=(rel.has(`${a.id}\0${b.id}`)&&rel.has(`${b.id}\0${a.id}`));if(mutual){clusters.push({nodes:[a.id,b.id],edgeCount:2});seen.add(key);}}}
  const result={scriptCompleted:true,entryPointCandidates:entries.slice(0,5),fanInRanking:rank(fanIn,'fanIn'),fanOutRanking:rank(fanOut,'fanOut'),bfsTraversal:{startNode:start||null,order,depthMap,byDepth},nonCodeFiles,clusters:clusters.slice(0,10),layers:{count:layers.length,list:layers},nodeSummaryIndex:Object.fromEntries(nodes.map(n=>[n.id,{name:n.name,type:n.type,summary:n.summary}])),totalNodes:nodes.length,totalEdges:edges.length};
  fs.writeFileSync(output,JSON.stringify(result,null,2));
} catch (e) { process.stderr.write(`${e.message}\n`); process.exit(1); }
