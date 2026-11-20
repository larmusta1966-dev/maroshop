import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'

export async function handleMcpRequest(
  request: Request,
  server: McpServer,
): Promise<Response> {
  try {
    const jsonRpcRequest = (await request.json()) as JSONRPCMessage

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair()

    let resolveResponse: (message: JSONRPCMessage) => void = () => {}
    const responsePromise = new Promise<JSONRPCMessage>((resolve) => {
      resolveResponse = resolve
    })

    clientTransport.onmessage = (message: JSONRPCMessage) => {
      resolveResponse(message)
    }

    await server.connect(serverTransport)
    await clientTransport.start()
    await clientTransport.send(jsonRpcRequest)

    if (
      typeof jsonRpcRequest === 'object' &&
      jsonRpcRequest !== null &&
      'id' in jsonRpcRequest
    ) {
      let timeoutId: ReturnType<typeof setTimeout> | undefined
      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          void clientTransport.close()
          reject(new Error('MCP request timed out'))
        }, 30_000)
      })

      let responseData: JSONRPCMessage
      try {
        responseData = await Promise.race([responsePromise, timeoutPromise])
      } finally {
        if (timeoutId) clearTimeout(timeoutId)
      }

      await clientTransport.close()
      return Response.json(responseData)
    }

    await clientTransport.close()
    return new Response(null, { status: 202 })
  } catch (error) {
    console.error('MCP handler error:', error)

    // Return a JSON-RPC error response
    return Response.json(
      {
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: 'Internal server error',
        },
        id: null,
      },
      {
        status: 500,
        headers: {
          'Content-Type': 'application/json',
        },
      },
    )
  }
}
