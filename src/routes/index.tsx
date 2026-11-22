import { createFileRoute, Link } from '@tanstack/react-router'

export const Route = createFileRoute('/')({ component: Home })

function Home() {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold">Welcome to TanStack Start</h1>
      <p className="mt-4 text-lg">
        Edit <code>src/routes/index.tsx</code> to get started.
      </p>
      <Link
        className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground"
        to="/sign-in"
      >
        Se connecter ou créer un compte
      </Link>
    </div>
  )
}
