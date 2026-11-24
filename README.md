Welcome to your new TanStack Start app!

# Getting Started

To run this application:

```bash
bun install
bun run dev
```

# Building For Production

To build this application for production:

```bash
bun run build
```

## Email (Resend)

Contact-form submissions (`/api/contact`) are sent through [Resend](https://resend.com) from the verified `marocshop.jp` domain. The sending code lives in `src/lib/email.ts`.

### Environment variables

Copy `.env.example` to `.env.local` and set:

| Variable | Purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | Password for the local Postgres container. Set a strong value. |
| `DATABASE_URL` | App connection string; use the same password as `POSTGRES_PASSWORD`. |
| `MCP_API_TOKEN` | Random bearer token required for `POST /mcp`; generate one with `openssl rand -hex 32`. |
| `RESEND_API_KEY` | Resend API key. A *Sending access* key scoped to `marocshop.jp` is enough for the contact form. |
| `RESEND_FROM_EMAIL` | Sender address, must be on `marocshop.jp`. Defaults to `contact@marocshop.jp`. |
| `RESEND_TO_EMAIL` | Inbox that receives submissions. Defaults to the address in `RESEND_FROM_EMAIL`. |
| `BETTER_AUTH_SECRET` | Secret used to sign and encrypt Better Auth data. Generate a unique value with `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | Canonical app origin, such as `http://localhost:3000` locally and the HTTPS site URL in production. |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Comma-separated origins allowed to make auth requests. Include local and production origins as needed. |
| `STORE_ADMIN_USER_ID` | User ID allowed into `/admin`. Set it only after the owner's first successful OTP sign-in. |
| `REDIS_URL` | Redis connection URL used for atomic auth rate-limit counters. Sessions and OTP verification records stay in PostgreSQL. |

The contact form limits each client address to five submissions per 15 minutes using Redis and includes a honeypot field. Requests over the limit receive `429`; if Redis is unavailable, the endpoint fails closed with `503`. In production, run behind a trusted proxy that overwrites `CF-Connecting-IP`, `X-Real-IP`, or `X-Forwarded-For`, and prevent direct public access to the app server. Without a client address header, requests share a single fallback limit.

The local Postgres service also reads `POSTGRES_PASSWORD` from `.env.local`. Start it with:

```bash
docker compose --env-file .env.local up -d postgres redis
```

The `/mcp` endpoint returns `503` until `MCP_API_TOKEN` is configured. Send it as an `Authorization: Bearer <token>` header. Todo data is stored in Postgres, so apply the Drizzle schema before using the `addTodo` tool.

## Member authentication

Members can browse the public catalog without signing in. `/sign-in` sends a six-digit email OTP through Resend; a new member account is created only after that code is verified. OTPs expire after five minutes and allow three attempts. Sessions last seven days and refresh while active. The account page shows the member email and provides sign out.

The auth tables are in `src/db/schema.ts`. Generate and apply the migration with:

```bash
bun run db:generate
bun run db:migrate
```

Redis stores only rate-limit counters through Better Auth's atomic custom storage interface. In production, set `REDIS_URL` to a private Redis endpoint and ensure its configuration does not evict rate-limit keys under memory pressure. The local Compose Redis configuration is for development.

### Configure the single administrator

1. Start the app and sign in once using the owner's email. This creates the owner account as a regular member.
2. Read that account's `id` from the PostgreSQL `"user"` table using an operator database connection.
3. Set `STORE_ADMIN_USER_ID` to that ID and restart the app. Public sign-up cannot assign or change this value.

The owner dashboard is at `/admin`; member management is at `/admin/users`; category management is at `/admin/categories`. The member list searches name and email, supports status filters and 25-member pages, and excludes the configured owner from member counts and member actions. The owner can edit member names, deactivate accounts, reactivate them, and review each member's audit history. Email addresses are read-only in the dashboard.

Category management supports a fixed two-level category/subcategory tree, generated unique slugs that remain stable after renames, active/inactive status, search, and alphabetical ordering. Deactivating a category hides its active subcategories without changing their saved status. Categories with subcategories cannot be deleted until those subcategories are moved or deleted.

Deactivation retains the member record, revokes all sessions, and blocks new sign-ins. Status changes are audited and send a neutral email through Resend; if delivery fails, the account change remains in effect and the dashboard reports the failure. The optional admin reason is stored only in the audit history and is not included in email.

Apply the admin schema migrations before using member or category management:

```bash
bun run db:migrate
```

Every admin server function checks `requireStoreOwnerFromHeaders`; route protection alone is not authorization. Future purchase handlers must call `requireMemberFromHeaders(request.headers)` on the server. This starter repository still does not contain cart, checkout, product, or order routes.

### Verify the domain (one-time, in the Resend dashboard)

1. Add `marocshop.jp` at https://resend.com/domains (default region `us-east-1`; use your region below if you picked another one).
2. Publish the DNS records Resend shows for the domain:

| Type | Name | Value |
| --- | --- | --- |
| MX | `send.marocshop.jp` | `feedback-smtp.us-east-1.amazonses.com` (priority `10`) |
| TXT | `send.marocshop.jp` | `v=spf1 include:amazonses.com ~all` |
| TXT | `resend._domainkey.marocshop.jp` | DKIM public key copied from the dashboard |

3. Optional but recommended — DMARC: TXT record at `_dmarc.marocshop.jp` with `v=DMARC1; p=none; rua=mailto:contact@marocshop.jp`.
4. Wait until the domain shows **Verified**. Sends from an unverified domain are rejected by Resend.

Send-only API keys cannot read the domain list over the API, so verification status is checked in the dashboard.

### Testing the setup

```bash
bun run email:test
```

This sends a sample contact email through the exact production path and prints the Resend message id, or the API error.

## Tests

Vitest runs the test suite in jsdom. React Testing Library is used for component behavior tests. Test files live alongside source files with a `.test.ts` or `.test.tsx` suffix.

```bash
bun run test
bun run test:watch
```

## Styling

This project uses [Tailwind CSS](https://tailwindcss.com/) for styling.

### Removing Tailwind CSS

If you prefer not to use Tailwind CSS:

1. Remove the demo pages in `src/routes/demo/`
2. Replace the Tailwind import in `src/styles.css` with your own styles
3. Remove `tailwindcss()` from the plugins array in `vite.config.ts`
4. Remove `@tailwindcss/vite` and `tailwindcss` from `package.json`

## Linting & Formatting

This project uses [Biome](https://biomejs.dev/) for linting and formatting. The following scripts are available:


```bash
bun run lint
bun run format
bun run check
```


## Deploy with Nitro

This project uses Nitro as a generic server adapter, so it can run on any Node-compatible host.

```bash
bun run build
node .output/server/index.mjs
```

The build output is a self-contained Node server. To deploy, push the `.output/` directory to your host (Render, Fly.io, your own VPS, etc.) and run the server command above.

For host-specific presets (Vercel, Netlify, Cloudflare, AWS Lambda, etc.) and tuning, see https://v3.nitro.build/deploy.


## Shadcn

Add components using the latest version of [Shadcn](https://ui.shadcn.com/).

```bash
bunx shadcn@latest add button
```



## Routing

This project uses [TanStack Router](https://tanstack.com/router) with file-based routing. Routes are managed as files in `src/routes`.

### Adding A Route

To add a new route to your application just add a new file in the `./src/routes` directory.

TanStack will automatically generate the content of the route file for you.

Now that you have two routes you can use a `Link` component to navigate between them.

### Adding Links

To use SPA (Single Page Application) navigation you will need to import the `Link` component from `@tanstack/react-router`.

```tsx
import { Link } from "@tanstack/react-router";
```

Then anywhere in your JSX you can use it like so:

```tsx
<Link to="/about">About</Link>
```

This will create a link that will navigate to the `/about` route.

More information on the `Link` component can be found in the [Link documentation](https://tanstack.com/router/v1/docs/framework/react/api/router/linkComponent).

### Using A Layout

In the File Based Routing setup the layout is located in `src/routes/__root.tsx`. Anything you add to the root route will appear in all the routes. The route content will appear in the JSX where you render `{children}` in the `shellComponent`.

Here is an example layout that includes a header:

```tsx
import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'My App' },
    ],
  }),
  shellComponent: ({ children }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <header>
          <nav>
            <Link to="/">Home</Link>
            <Link to="/about">About</Link>
          </nav>
        </header>
        {children}
        <Scripts />
      </body>
    </html>
  ),
})
```

More information on layouts can be found in the [Layouts documentation](https://tanstack.com/router/latest/docs/framework/react/guide/routing-concepts#layouts).

## Server Functions

TanStack Start provides server functions that allow you to write server-side code that seamlessly integrates with your client components.

```tsx
import { createServerFn } from '@tanstack/react-start'

const getServerTime = createServerFn({
  method: 'GET',
}).handler(async () => {
  return new Date().toISOString()
})

// Use in a component
function MyComponent() {
  const [time, setTime] = useState('')
  
  useEffect(() => {
    getServerTime().then(setTime)
  }, [])
  
  return <div>Server time: {time}</div>
}
```

## API Routes

You can create API routes by using the `server` property in your route definitions:

```tsx
import { createFileRoute } from '@tanstack/react-router'
import { json } from '@tanstack/react-start'

export const Route = createFileRoute('/api/hello')({
  server: {
    handlers: {
      GET: () => json({ message: 'Hello, World!' }),
    },
  },
})
```

## Data Fetching

There are multiple ways to fetch data in your application. You can use TanStack Query to fetch data from a server. But you can also use the `loader` functionality built into TanStack Router to load the data for a route before it's rendered.

For example:

```tsx
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/people')({
  loader: async () => {
    const response = await fetch('https://swapi.dev/api/people')
    return response.json()
  },
  component: PeopleComponent,
})

function PeopleComponent() {
  const data = Route.useLoaderData()
  return (
    <ul>
      {data.results.map((person) => (
        <li key={person.name}>{person.name}</li>
      ))}
    </ul>
  )
}
```

Loaders simplify your data fetching logic dramatically. Check out more information in the [Loader documentation](https://tanstack.com/router/latest/docs/framework/react/guide/data-loading#loader-parameters).



# Learn More

You can learn more about all of the offerings from TanStack in the [TanStack documentation](https://tanstack.com).

For TanStack Start specific documentation, visit [TanStack Start](https://tanstack.com/start).
