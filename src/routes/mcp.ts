import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { createFileRoute } from '@tanstack/react-router'
import { Buffer } from 'node:buffer'
import { timingSafeEqual } from 'node:crypto'
import z from 'zod'

import { addTodo } from '#/mcp-todos'
import { handleMcpRequest } from '#/utils/mcp-handler'

function createMcpServer() {
  const server = new McpServer({
    name: 'maroshop-server',
    version: '1.0.0',
  })

  server.registerTool(
    'addTodo',
    {
      title: 'Add a todo',
      description: 'Add a todo to the list of todos',
      inputSchema: {
        title: z.string().trim().min(1).max(500).describe('The title of the todo'),
      },
    },
    async ({ title }) => {
      const todo = await addTodo(title)
      return {
        content: [{ type: 'text', text: `Added todo #${todo.id}: ${todo.title}` }],
      }
    },
  )

  return server
}

function isAuthorized(request: Request, expectedToken: string): boolean {
  const authorization = request.headers.get('authorization')
  if (!authorization?.startsWith('Bearer ')) return false

  const received = Buffer.from(authorization.slice('Bearer '.length))
  const expected = Buffer.from(expectedToken)
  return received.length === expected.length && timingSafeEqual(received, expected)
}

export const Route = createFileRoute('/mcp')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = process.env.MCP_API_TOKEN
        if (!token) {
          return Response.json(
            { message: 'MCP endpoint is not configured' },
            { status: 503 },
          )
        }

        if (!isAuthorized(request, token)) {
          return Response.json({ message: 'Unauthorized' }, { status: 401 })
        }

        return handleMcpRequest(request, createMcpServer())
      },
    },
  },
})
