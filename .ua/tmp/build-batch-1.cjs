const fs = require('fs')
const input = JSON.parse(fs.readFileSync('.ua/tmp/ua-file-analyzer-input-1.json', 'utf8'))
const extracted = JSON.parse(fs.readFileSync('.ua/tmp/ua-file-extract-results-1.json', 'utf8'))
const fileInfo = Object.fromEntries(input.batchFiles.map(f => [f.path, f]))
const typeFor = f => f.fileCategory === 'config' ? 'config' : f.fileCategory === 'docs' ? 'document' : f.fileCategory === 'infra' ? 'service' : f.fileCategory === 'data' ? 'table' : 'file'
const nodes = extracted.results.map(r => {
  const f = fileInfo[r.path]
  const name = r.path.split('/').pop()
  const metrics = r.metrics || {}
  let summary, tags
  if (r.path.endsWith('devtools.tsx')) { summary = 'Exports the TanStack Router developer tools panel for inclusion in the root document.'; tags = ['component','devtools','router'] }
  else if (r.path.endsWith('root-provider.tsx')) { summary = 'Creates the query client context and provides the TanStack Query provider used by the application router.'; tags = ['provider','query-client','context'] }
  else if (r.path.endsWith('auth-client.ts')) { summary = 'Configures the browser-side Better Auth client and its email OTP plugin for member sign-in.'; tags = ['authentication','client','email-otp'] }
  else if (r.path.endsWith('auth.functions.ts')) { summary = 'Defines the server function that derives the current member and store-owner context from the request session.'; tags = ['authentication','server-function','access-control'] }
  else if (r.path.endsWith('routeTree.gen.ts')) { summary = 'Generated TanStack Router route tree connecting the root, account, admin, API, and public route modules.'; tags = ['generated','routing','route-tree'] }
  else if (r.path.endsWith('router.tsx')) { summary = 'Builds and exports the application router, attaching the shared query context and SSR query integration.'; tags = ['entry-point','router','server-rendering'] }
  else if (r.path.endsWith('routes/__root.tsx')) { summary = 'Defines the root route context, page metadata, global stylesheet, document shell, and developer tools.'; tags = ['root-route','document-shell','layout'] }
  else if (r.path.endsWith('routes/account.tsx')) { summary = 'Implements the authenticated member account page, showing account details and a store-owner administration link.'; tags = ['route','account','authentication'] }
  else if (r.path.endsWith('routes/admin.tsx')) { summary = 'Provides the protected administration layout and navigation after verifying the signed-in user is the store owner.'; tags = ['route','admin','access-control'] }
  else if (r.path.endsWith('routes/admin.users.tsx')) { summary = 'Defines shared routing and search validation for the paginated, filterable admin user pages.'; tags = ['route','admin','search-validation'] }
  else if (r.path.endsWith('routes/index.tsx')) { summary = 'Renders the storefront landing route with a sign-in call to action.'; tags = ['route','home-page','storefront'] }
  else if (r.path.endsWith('routes/mcp.ts')) { summary = 'Defines the bearer-token-protected MCP endpoint and registers the addTodo tool for JSON-RPC requests.'; tags = ['api-handler','mcp','security'] }
  else { summary = 'Bridges incoming MCP JSON-RPC requests to an in-memory server transport and returns the corresponding HTTP response.'; tags = ['mcp','transport','request-handler'] }
  const complexity = (r.nonEmptyLines ?? f.sizeLines) > 200 ? 'complex' : (r.nonEmptyLines ?? f.sizeLines) > 50 ? 'moderate' : 'simple'
  return {id: `${typeFor(f)}:${r.path}`, type: typeFor(f), name, filePath:r.path, summary, tags, complexity}
})
const functions = [
  ['src/integrations/tanstack-query/root-provider.tsx','getContext',3,9,'Creates a fresh TanStack Query client and exposes it as router context.',['context','query-client','provider']],
  ['src/integrations/tanstack-query/root-provider.tsx','TanstackQueryProvider',10,10,'Exports the TanStack Query provider component used by the application integration.',['component','provider','query']],
  ['src/lib/auth.functions.ts','getAuthContext',6,20,'Loads the current session and returns the member identity with a store-owner authorization flag.',['authentication','server-function','access-control']],
  ['src/router.tsx','getRouter',8,22,'Creates the typed TanStack Router with shared query context, route tree, and SSR query integration.',['router','entry-point','server-rendering']],
  ['src/routes/__root.tsx','RootDocument',43,67,'Renders the HTML document shell with route head content, application children, developer tools, and scripts.',['document-shell','layout','root-route']],
  ['src/routes/account.tsx','AccountPage',16,52,'Renders the signed-in member account details and conditionally links store owners to administration.',['account','route','member']],
  ['src/routes/admin.tsx','AdminLayout',22,79,'Renders the administration navigation and nested route outlet for the verified store owner.',['admin','layout','route']],
  ['src/routes/admin.users.tsx','validateAdminUsersSearch',5,17,'Normalizes the admin user list page, query string, and status filter from route search parameters.',['admin','validation','search']],
  ['src/routes/index.tsx','Home',5,20,'Renders the storefront home page with a link to sign in or create an account.',['home-page','route','storefront']],
  ['src/routes/mcp.ts','createMcpServer',10,34,'Constructs the MCP server and registers the addTodo tool with title validation.',['mcp','server','tool-registration']],
  ['src/utils/mcp-handler.ts','handleMcpRequest',6,76,'Processes an MCP JSON-RPC request through paired in-memory transports, applying a timeout and returning protocol responses.',['mcp','request-handler','transport']],
]
for (const [path,name,start,end,summary,tags] of functions) nodes.push({id:`function:${path}:${name}`, type:'function', name, filePath:path, lineRange:[start,end], summary, tags, complexity:(end-start+1)>50?'moderate':'simple'})
const edges=[]
for (const [source, targets] of Object.entries(input.batchImportData)) for (const target of targets) edges.push({source:`file:${source}`, target:`file:${target}`, type:'imports', direction:'forward', weight:0.7})
for (const [path,name] of functions) edges.push({source:`file:${path}`,target:`function:${path}:${name}`,type:'contains',direction:'forward',weight:1.0})
for (const [path,name] of [
  ['src/integrations/tanstack-query/root-provider.tsx','getContext'],
  ['src/integrations/tanstack-query/root-provider.tsx','TanstackQueryProvider'],
  ['src/lib/auth.functions.ts','getAuthContext'],
  ['src/router.tsx','getRouter'],
  ['src/routes/admin.users.tsx','validateAdminUsersSearch'],
  ['src/utils/mcp-handler.ts','handleMcpRequest']
]) edges.push({source:`file:${path}`,target:`function:${path}:${name}`,type:'exports',direction:'forward',weight:0.8})
edges.push(
 {source:'function:src/router.tsx:getRouter',target:'function:src/integrations/tanstack-query/root-provider.tsx:getContext',type:'calls',direction:'forward',weight:0.8},
 {source:'function:src/routes/mcp.ts:createMcpServer',target:'function:src/mcp-todos.ts:addTodo',type:'calls',direction:'forward',weight:0.8},
 {source:'file:src/routes/mcp.ts',target:'function:src/routes/mcp.ts:createMcpServer',type:'contains',direction:'forward',weight:1.0},
 {source:'file:src/routes/mcp.ts',target:'function:src/utils/mcp-handler.ts:handleMcpRequest',type:'calls',direction:'forward',weight:0.8}
)
const expectedImports=Object.values(input.batchImportData).reduce((n,a)=>n+a.length,0)
if (edges.filter(e=>e.type==='imports').length!==expectedImports) throw new Error('import edge count mismatch')
fs.writeFileSync('.ua/intermediate/batch-1.json', JSON.stringify({nodes,edges},null,2))
