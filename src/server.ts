import { createPool } from './database.js'
import { createApp } from './app.js'

async function main(): Promise<void> {
  const pool = createPool()
  const { app } = await createApp({ pool })

  const port = Number(process.env.PORT || 3000)
  const server = app.listen(port, () => {
    console.log(`Meratus logistics server listening on port ${port}`)
  })

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`Received ${signal}; shutting down...`)
    server.close(async () => {
      try {
        await pool.end()
      } catch (err) {
        console.error('Error closing pool:', err)
      }
      process.exit(0)
    })
  }

  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

main().catch((err: unknown) => {
  console.error('Failed to start server:', err)
  process.exit(1)
})
