const fs = require('fs');
const path = require('path');
const [inputPath, outputPath] = process.argv.slice(2);
try {
  const input = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
  const nodes = input.fileNodes || [];
  const edges = input.allEdges || [];
  const imports = input.importEdges || [];
  const types = new Set(['file','config','document','service','pipeline','table','schema','resource','endpoint']);
  const nodeById = new Map(nodes.map(n => [n.id,n]));
  const paths = nodes.map(n => n.filePath || '').filter(Boolean);
  const split = paths.map(p => p.split('/'));
  let common = [];
  if (split.length) {
    for (let i=0; split.every(parts => parts[i] && parts[i] === split[0][i]); i++) common.push(split[0][i]);
    if (common.length && paths.some(p => p.split('/').length > common.length)) common.push('');
  }
  const groupOf = n => {
    const p = (n.filePath || '').split('/');
    let i = 0;
    while (i < common.length && common[i] && p[i] === common[i]) i++;
    if (i < p.length - 1) return p[i] || '(root)';
    return '(root)';
  };
  const directoryGroups = {};
  const nodeTypeGroups = {};
  for (const n of nodes) {
    const g=groupOf(n); (directoryGroups[g] ||= []).push(n.id);
    (nodeTypeGroups[n.type] ||= []).push(n.id);
  }
  const groupCounts = {};
  const catCounts = {};
  const fanIn = {}, fanOut = {};
  for (const e of imports) {
    const a=nodeById.get(e.source), b=nodeById.get(e.target); if(!a||!b) continue;
    const ga=groupOf(a), gb=groupOf(b);
    if(ga!==gb) { const k=ga+' -> '+gb; groupCounts[k]=(groupCounts[k]||0)+1; }
    fanOut[e.source]=(fanOut[e.source]||0)+1; fanIn[e.target]=(fanIn[e.target]||0)+1;
  }
  const internal={}, total={};
  for(const e of imports){ const a=nodeById.get(e.source),b=nodeById.get(e.target);if(!a||!b)continue;const ga=groupOf(a),gb=groupOf(b); total[ga]=(total[ga]||0)+1;total[gb]=(total[gb]||0)+1;if(ga===gb)internal[ga]=(internal[ga]||0)+1; }
  for(const e of edges){const a=nodeById.get(e.source),b=nodeById.get(e.target);if(!a||!b)continue;const k=a.type+' -> '+b.type+' ('+e.type+')';catCounts[k]=(catCounts[k]||0)+1;}
  const pattern = {};
  const map={routes:'api',api:'api',components:'ui',ui:'ui',pages:'ui',lib:'service',utils:'utility',db:'data',drizzle:'data',public:'assets',scripts:'test',test:'test',tests:'test','.ua':'analysis-data','.agents':'documentation'};
  for(const g of Object.keys(directoryGroups)) pattern[g]=map[g]|| (g==='(root)'?'root':'other');
  const fp = paths;
  const infraFiles=fp.filter(p=>/dockerfile|docker-compose|\.tf$|\.tfvars$|^k8s\/|^kubernetes\//i.test(p));
  const deploymentTopology={hasDockerfile:fp.some(p=>/\/Dockerfile$|^Dockerfile$/i.test(p)),hasCompose:fp.some(p=>/docker-compose\.(yml|yaml)$/.test(p)),hasK8s:fp.some(p=>/^k8s\/|^kubernetes\//.test(p)),hasTerraform:fp.some(p=>/\.tf$/.test(p)),hasCI:fp.some(p=>/^\.github\/workflows\//.test(p)||p==='.gitlab-ci.yml'||p==='Jenkinsfile'),infraFiles};
  const dataPipeline={schemaFiles:fp.filter(p=>/schema\.(sql|graphql|gql|proto|prisma)$/i.test(p)),migrationFiles:fp.filter(p=>/\/\d+.*\.sql$/.test(p)),dataModelFiles:fp.filter(p=>/src\/(db|models|data)\//.test(p)),apiHandlerFiles:fp.filter(p=>/src\/routes\//.test(p))};
  const docGroups=Object.keys(directoryGroups).filter(g=>directoryGroups[g].some(id=>nodeById.get(id).type==='document'));
  const groups=Object.keys(directoryGroups);
  const out={scriptCompleted:true,directoryGroups,nodeTypeGroups,crossCategoryEdges:Object.entries(catCounts).map(([key,count])=>({relationship:key,count})),interGroupImports:Object.entries(groupCounts).map(([key,count])=>({relationship:key,count})),intraGroupDensity:Object.fromEntries(groups.map(g=>({[g]:{internalEdges:internal[g]||0,totalEdges:total[g]||0,density:total[g]?(internal[g]||0)/total[g]:0}})).flatMap(Object.entries)),patternMatches:pattern,deploymentTopology,dataPipeline,docCoverage:{groupsWithDocs:docGroups.length,totalGroups:groups.length,coverageRatio:groups.length?docGroups.length/groups.length:0,undocumentedGroups:groups.filter(g=>!docGroups.includes(g))},dependencyDirection:Object.entries(groupCounts).map(([rel,count])=>({relationship:rel,count})),fileStats:{totalFileNodes:nodes.filter(n=>types.has(n.type)).length,filesPerGroup:Object.fromEntries(groups.map(g=>[g,directoryGroups[g].length])),nodeTypeCounts:Object.fromEntries(Object.entries(nodeTypeGroups).map(([k,v])=>[k,v.length]))},fileFanIn:Object.fromEntries(Object.entries(fanIn).sort((a,b)=>b[1]-a[1]).slice(0,20)),fileFanOut:Object.fromEntries(Object.entries(fanOut).sort((a,b)=>b[1]-a[1]).slice(0,20))};
  fs.writeFileSync(outputPath,JSON.stringify(out,null,2));
} catch(e) { console.error(e.stack||e); process.exit(1); }
