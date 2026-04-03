#!/usr/bin/env node
/**
 * claude-air-proxy
 * ─────────────────────────────────────────────────────────────────
 * Sits between Claude Code CLI and any OpenAI-compatible endpoint.
 * Claude Code sends Anthropic /v1/messages → this proxy converts
 * it to OpenAI /chat/completions → forwards to your gateway.
 *
 * Config via environment variables (see .env.example)
 */

require("dotenv").config()

const http  = require("http")
const https = require("https")
const url   = require("url")

const PORT         = parseInt(process.env.PROXY_PORT  || "4000")
const GATEWAY_URL  = process.env.GATEWAY_BASE_URL     || ""
const API_KEY      = process.env.GATEWAY_API_KEY      || ""
const DEFAULT_MODEL = process.env.DEFAULT_MODEL       || "claude-opus-4-5"

if (!GATEWAY_URL || !API_KEY) {
  console.error("ERROR: GATEWAY_BASE_URL and GATEWAY_API_KEY must be set.")
  console.error("Copy .env.example to .env and fill in your values.")
  process.exit(1)
}

const parsed   = url.parse(GATEWAY_URL.replace(/\/$/, ""))
const isHttps  = parsed.protocol === "https:"
const hostname = parsed.hostname
const port     = parsed.port || (isHttps ? 443 : 80)
const basePath = parsed.pathname || ""

// ── Format converters ──────────────────────────────────────────

function toOpenAI(body) {
  const messages = []

  if (body.system) {
    const systemText = Array.isArray(body.system)
      ? body.system.filter(b => b.type === "text").map(b => b.text).join("\n")
      : String(body.system)
    messages.push({ role: "system", content: systemText })
  }

  for (const m of body.messages || []) {
    const content = Array.isArray(m.content)
      ? m.content.filter(b => b.type === "text").map(b => b.text).join("")
      : String(m.content || "")
    messages.push({ role: m.role, content })
  }

  const payload = {
    model:      body.model || DEFAULT_MODEL,
    max_tokens: body.max_tokens || 4096,
    messages,
  }

  if (body.temperature !== undefined) payload.temperature = body.temperature
  if (body.top_p      !== undefined) payload.top_p       = body.top_p

  return payload
}

function toAnthropic(oai, model) {
  const choice = oai.choices?.[0]
  const text   = choice?.message?.content || ""
  return {
    id:      oai.id || ("msg_" + Date.now()),
    type:    "message",
    role:    "assistant",
    model:   model,
    content: [{ type: "text", text }],
    stop_reason: choice?.finish_reason === "stop" ? "end_turn" : (choice?.finish_reason || "end_turn"),
    stop_sequence: null,
    usage: {
      input_tokens:  oai.usage?.prompt_tokens    || 0,
      output_tokens: oai.usage?.completion_tokens || 0,
    },
  }
}

// ── HTTP proxy ─────────────────────────────────────────────────

function forwardToGateway(oaiBody, callback) {
  const bodyStr = JSON.stringify(oaiBody)
  const options = {
    hostname,
    port,
    path:   basePath + "/chat/completions",
    method: "POST",
    headers: {
      "Content-Type":   "application/json",
      "Content-Length": Buffer.byteLength(bodyStr),
      "Authorization":  "Bearer " + API_KEY,
    },
  }

  const transport = isHttps ? https : http
  const req = transport.request(options, res => {
    let data = ""
    res.on("data", c => data += c)
    res.on("end", () => callback(null, res.statusCode, data))
  })

  req.on("error", err => callback(err))
  req.write(bodyStr)
  req.end()
}

// ── Server ─────────────────────────────────────────────────────

const server = http.createServer((req, res) => {
  const { pathname } = url.parse(req.url)

  // Health / info
  if (req.method === "GET" && pathname === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" })
    return res.end(JSON.stringify({
      status:  "ok",
      proxy:   "claude-air-proxy",
      gateway: GATEWAY_URL,
      model:   DEFAULT_MODEL,
    }))
  }

  // Only handle POST /v1/messages
  if (req.method !== "POST" || !pathname.endsWith("/messages")) {
    res.writeHead(404, { "Content-Type": "application/json" })
    return res.end(JSON.stringify({ error: "Not found — send POST /v1/messages" }))
  }

  let raw = ""
  req.on("data", chunk => raw += chunk)
  req.on("end", () => {
    let body
    try { body = JSON.parse(raw) } catch {
      res.writeHead(400, { "Content-Type": "application/json" })
      return res.end(JSON.stringify({ error: "Invalid JSON" }))
    }

    const model   = body.model || DEFAULT_MODEL
    const oaiBody = toOpenAI(body)

    forwardToGateway(oaiBody, (err, status, data) => {
      if (err) {
        console.error("[proxy] gateway error:", err.message)
        res.writeHead(502, { "Content-Type": "application/json" })
        return res.end(JSON.stringify({ error: err.message }))
      }

      try {
        const oai       = JSON.parse(data)
        if (oai.error) {
          console.error("[proxy] gateway returned error:", JSON.stringify(oai.error))
          res.writeHead(status || 500, { "Content-Type": "application/json" })
          return res.end(JSON.stringify({ error: oai.error }))
        }
        const anthropic = toAnthropic(oai, model)
        res.writeHead(200, { "Content-Type": "application/json" })
        res.end(JSON.stringify(anthropic))
      } catch (e) {
        console.error("[proxy] parse error:", e.message, "| raw:", data.slice(0, 200))
        res.writeHead(500, { "Content-Type": "application/json" })
        res.end(JSON.stringify({ error: "Failed to parse gateway response" }))
      }
    })
  })
})

server.listen(PORT, "127.0.0.1", () => {
  console.log("╔══════════════════════════════════════╗")
  console.log("║       claude-air-proxy  ready        ║")
  console.log("╠══════════════════════════════════════╣")
  console.log(`║  Listening : http://localhost:${PORT}   ║`)
  console.log(`║  Gateway   : ${GATEWAY_URL.slice(0, 22).padEnd(22)} ║`)
  console.log(`║  Model     : ${DEFAULT_MODEL.slice(0, 22).padEnd(22)} ║`)
  console.log("╚══════════════════════════════════════╝")
  console.log("")
  console.log("Claude Code env:")
  console.log(`  ANTHROPIC_BASE_URL=http://localhost:${PORT}`)
  console.log(`  ANTHROPIC_API_KEY=${API_KEY.slice(0, 10)}...`)
})
