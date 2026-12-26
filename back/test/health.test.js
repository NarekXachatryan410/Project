const test = require("node:test")
const assert = require("node:assert/strict")
const { app } = require("../index")

test("health endpoint returns ok", async () => {
  const server = app.listen(0)
  await new Promise((resolve) => server.once("listening", resolve))
  const port = server.address().port

  try {
    const response = await fetch(`http://127.0.0.1:${port}/health`)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { status: "ok" })
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})

test("unknown routes are handled by Express", async () => {
  const server = app.listen(0)
  await new Promise((resolve) => server.once("listening", resolve))
  const port = server.address().port

  try {
    const response = await fetch(`http://127.0.0.1:${port}/definitely-not-a-route`)
    assert.equal(response.status, 404)
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    )
  }
})
