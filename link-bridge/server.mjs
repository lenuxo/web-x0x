import { spawn } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { WebSocket, WebSocketServer } from 'ws'

const host = '127.0.0.1'
const port = 17373
const origin = `http://${host}:${port}`
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const binary = fileURLToPath(new URL(`./build/web-x0x-link${process.platform === 'win32' ? '.exe' : ''}`, import.meta.url))
const allowedOrigins = new Set([origin, 'https://lenuxo.github.io'])
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml' }

try {
  await Promise.all([access(binary), access(resolve(dist, 'index.html'))])
} catch {
  throw new Error('Build Web X0X and the Link Bridge first. See README.md.')
}

const link = spawn(binary, [], { stdio: ['pipe', 'pipe', 'inherit'] })
const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 })
const pending = new Map()
let requestId = 0

function sendCommand(command) {
  if (link.stdin.writable) link.stdin.write(command + '\n')
}

createInterface({ input: link.stdout }).on('line', (line) => {
  let sample
  try { sample = JSON.parse(line) } catch { return }
  const request = pending.get(sample.id)
  if (!request) return
  pending.delete(sample.id)
  request.client.pending = undefined
  if (request.client.readyState === WebSocket.OPEN) {
    request.client.send(JSON.stringify({ type: 'sample', id: request.id, time: sample.time,
      beat: sample.beat, tempo: sample.tempo, peers: sample.peers }))
  }
})

sockets.on('connection', (client) => {
  if (sockets.clients.size === 1) sendCommand('enable 1')
  client.on('error', () => client.terminate())
  client.on('close', () => {
    pending.delete(client.pending)
    if (sockets.clients.size === 0) sendCommand('enable 0')
  })
  client.on('message', (raw, binary) => {
    if (binary) return
    let message
    try { message = JSON.parse(raw.toString()) } catch { return }
    if (message?.type === 'sample' && Number.isSafeInteger(message.id) && client.pending === undefined) {
      const id = ++requestId
      client.pending = id
      pending.set(id, { client, id: message.id })
      sendCommand(`sample ${id}`)
    } else if (message?.type === 'tempo' && Number.isFinite(message.bpm) && message.bpm >= 20 && message.bpm <= 999) {
      sendCommand(`tempo ${message.bpm}`)
    }
  })
})

const server = createServer(async (request, response) => {
  if (request.headers.host !== `${host}:${port}` || !['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(403).end()
    return
  }
  try {
    const path = decodeURIComponent(new URL(request.url, origin).pathname)
    const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path))
    if (!file.startsWith(resolve(dist) + sep)) return response.writeHead(404).end()
    const bytes = await readFile(file)
    response.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Content-Length': bytes.length, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-cache' })
    response.end(request.method === 'HEAD' ? undefined : bytes)
  } catch {
    response.writeHead(404).end()
  }
})

server.on('upgrade', (request, socket, head) => {
  if (request.url !== '/link' || request.headers.host !== `${host}:${port}` ||
    !allowedOrigins.has(request.headers.origin) || sockets.clients.size >= 8) {
    socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
    return
  }
  sockets.handleUpgrade(request, socket, head, (client) => sockets.emit('connection', client, request))
})

function close() {
  for (const client of sockets.clients) client.terminate()
  sockets.close()
  server.close()
  if (link.stdin.writable) link.stdin.end()
}

link.stdin.on('error', () => close())
link.on('error', (error) => { console.error(error.message); process.exitCode = 1; close() })
link.on('exit', (code) => { if (code) process.exitCode = code; close() })
server.on('error', (error) => { console.error(error.message); process.exitCode = 1; close() })
process.once('SIGINT', close)
process.once('SIGTERM', close)
server.listen(port, host, () => console.log(`Web X0X Link · ${origin}/`))
