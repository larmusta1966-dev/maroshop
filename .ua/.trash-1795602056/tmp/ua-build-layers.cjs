const fs=require('fs');
const input=JSON.parse(fs.readFileSync('.ua/tmp/architecture-context.json','utf8'));
const nodes=input.fileNodes;
const groups=[
  {id:'layer:ui',name:'Storefront UI',description:'Reusable React components and global styling that render the customer-facing storefront and account forms.', test:n=>n.type==='file'&&!/\.test\./.test(n.filePath)&&(n.filePath.startsWith('src/components/')||n.filePath==='src/styles.css')},
  {id:'layer:routing-api',name:'Routing and API',description:'TanStack routes and router metadata that connect storefront pages, admin screens, and server endpoints.',test:n=>n.type==='file'&&(n.filePath.startsWith('src/routes/')||n.filePath==='src/router.tsx'||n.filePath==='src/routeTree.gen.ts')},
  {id:'layer:application-services',name:'Application Services',description:'Authentication, admin operations, email delivery, MCP handling, shared utilities, and query integration used by route handlers and UI.',test:n=>n.type==='file'&&!n.filePath.startsWith('src/components/')&&!n.filePath.startsWith('src/routes/')&&!n.filePath.startsWith('src/db/')&&!n.filePath.startsWith('src/db-collections/')&&!n.filePath.startsWith('src/test/')&&!/\.test\./.test(n.filePath)&&n.filePath!=='src/router.tsx'&&n.filePath!=='src/routeTree.gen.ts'&&n.filePath!=='src/styles.css'&&!n.filePath.startsWith('.ua/')&&!n.filePath.startsWith('drizzle/')&&!n.filePath.startsWith('scripts/')&&!n.filePath.endsWith('config.ts')&&n.filePath!=='vitest.config.ts'&&n.filePath!=='.cursorrules'},
  {id:'layer:data-persistence',name:'Data and Persistence',description:'Drizzle schemas, database access, collection wiring, migrations, and generated snapshots that define Marocshop’s PostgreSQL data model.',test:n=>n.type==='table'||n.filePath.startsWith('drizzle/')||n.filePath==='drizzle.config.ts'||n.filePath.startsWith('src/db/')||n.filePath.startsWith('src/db-collections/')},
  {id:'layer:testing',name:'Testing',description:'Test cases, test setup, the email test script, and Vitest configuration that support local verification of application behavior.',test:n=>/\.test\./.test(n.filePath)||n.filePath.startsWith('src/test/')||n.filePath==='scripts/test-email.ts'||n.filePath==='vitest.config.ts'},
  {id:'layer:project-configuration',name:'Project Configuration',description:'Package, compiler, UI, lint, and build settings plus the Compose definition for running the application’s supporting services.',test:n=>(n.type==='config'&&!n.filePath.startsWith('.ua/')&&!n.filePath.startsWith('drizzle/meta/'))||n.type==='service'||n.filePath==='vite.config.ts'},
  {id:'layer:documentation',name:'Documentation and Guidance',description:'The project overview and repository-specific authentication and contributor guidance for developers working on the application.',test:n=>n.type==='document'||n.filePath==='.cursorrules'},
  {id:'layer:understand-artifacts',name:'Understand Analysis Artifacts',description:'Generated Understand scan, batch, and extraction files retained in the repository’s .ua workspace for graph analysis.',test:n=>n.filePath.startsWith('.ua/')||n.filePath==='.ua/tmp/build-batch-1.cjs'}
];
const layers=groups.map(g=>({...g,nodeIds:nodes.filter(g.test).map(n=>n.id)})).map(({test,...l})=>l).filter(l=>l.nodeIds.length);
const assigned=layers.flatMap(l=>l.nodeIds);
const counts={};for(const id of assigned)counts[id]=(counts[id]||0)+1;
const missing=nodes.filter(n=>!counts[n.id]).map(n=>n.id);
const duplicate=Object.entries(counts).filter(([,c])=>c!==1).map(([id,c])=>({id,count:c}));
if(layers.length<3||layers.length>10||missing.length||duplicate.length||assigned.length!==nodes.length){console.error(JSON.stringify({layers:layers.length,assigned:assigned.length,expected:nodes.length,missing,duplicate},null,2));process.exit(1);}
fs.writeFileSync('/home/mtake/hafapro/maroshop/.ua/intermediate/layers.json',JSON.stringify(layers,null,2)+'\n');
console.log(JSON.stringify({layers:layers.map(({id,name,nodeIds})=>({id,name,count:nodeIds.length})),totalAssigned:assigned.length},null,2));
