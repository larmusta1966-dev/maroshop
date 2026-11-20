import { db } from '#/db'
import { todos } from '#/db/schema'

export type Todo = {
  id: number
  title: string
}

export async function getTodos(): Promise<Todo[]> {
  return db.select({ id: todos.id, title: todos.title }).from(todos)
}

export async function addTodo(title: string): Promise<Todo> {
  const [todo] = await db
    .insert(todos)
    .values({ title })
    .returning({ id: todos.id, title: todos.title })

  if (!todo) {
    throw new Error('Todo could not be saved')
  }

  return todo
}
