const test = require("node:test")
const assert = require("node:assert/strict")
const { app } = require("../index")
const { app: socketApp } = require("../socket-connection/socket-server")

const withServer = async (application, run) => {
  const server = application.listen(0)
  await new Promise((resolve) => server.once("listening", resolve))
  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
}

test("voice uploads and downloads require authentication and are not public static files", async () => {
  await withServer(app, async (baseUrl) => {
    const upload = await fetch(`${baseUrl}/api/messages/voice`, { method: "POST" })
    assert.equal(upload.status, 401)

    const download = await fetch(
      `${baseUrl}/api/messages/voice/550e8400-e29b-41d4-a716-446655440000.bin`,
    )
    assert.equal(download.status, 401)

    const publicFile = await fetch(
      `${baseUrl}/uploads/voice/550e8400-e29b-41d4-a716-446655440000.bin`,
    )
    assert.equal(publicFile.status, 404)
  })
})

test("internal reaction broadcasts reject unsigned requests", async () => {
  await withServer(socketApp, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/internal/message-reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messageId: "not-a-real-message" }),
    })
    assert.equal(response.status, 401)
  })
})
