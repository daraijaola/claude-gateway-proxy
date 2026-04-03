# claude-air-proxy

Run **Claude Code CLI** (`claude`) against any OpenAI-compatible endpoint — AIR Gateway, OpenRouter, Groq, Together AI, Ollama, or your own router.

Claude Code speaks Anthropic's `/v1/messages` format. This proxy sits in the middle, converts it to OpenAI `/chat/completions`, and forwards to your provider of choice.

```
claude (CLI)  →  localhost:4000  →  your gateway  →  actual LLM
              Anthropic format      OpenAI format
```

No Anthropic account or API key needed.

---

## Quick start

```bash
git clone https://github.com/daraijaola/claude-air-proxy
cd claude-air-proxy
npm install
cp .env.example .env
# Edit .env — pick your provider and paste your key
nano .env
```

### Start the proxy

```bash
node proxy.js
```

### Point Claude Code at it

In a second terminal:

```bash
export ANTHROPIC_BASE_URL=http://localhost:4000
export ANTHROPIC_API_KEY=your-gateway-key
claude
```

---

## Providers

Open `.env.example` — every provider has a ready-to-paste block. Uncomment the one you want:

| Provider | Base URL | Key format |
|---|---|---|
| **AGENTR AIR** | `https://agentr-01.replit.app/api/v1` | `air-xxx` |
| **OpenRouter** | `https://openrouter.ai/api/v1` | `sk-or-v1-xxx` |
| **Groq** | `https://api.groq.com/openai/v1` | `gsk_xxx` |
| **Together AI** | `https://api.together.xyz/v1` | long hex string |
| **Ollama (local)** | `http://localhost:11434/v1` | `ollama` |
| Any OpenAI-compatible | your URL + `/v1` | your key |

---

## Keep it running (PM2)

```bash
npm install -g pm2
pm2 start pm2.config.js
pm2 save
pm2 startup   # auto-start on reboot
```

---

## Verify it works

```bash
# Health check
curl http://localhost:4000/health

# Test message
curl http://localhost:4000/v1/messages \
  -H "Content-Type: application/json" \
  -H "x-api-key: your-key" \
  -H "anthropic-version: 2023-06-01" \
  -d '{
    "model": "claude-opus-4-5",
    "max_tokens": 50,
    "messages": [{"role": "user", "content": "Say hello"}]
  }'
```

---

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `GATEWAY_BASE_URL` | — | **Required.** Your provider's base URL ending in `/v1` |
| `GATEWAY_API_KEY` | — | **Required.** Your provider API key |
| `DEFAULT_MODEL` | `claude-opus-4-5` | Model to use when not specified |
| `PROXY_PORT` | `4000` | Local port Claude Code connects to |

---

## Requirements

- Node.js 18+
- Claude Code CLI: `npm install -g @anthropic-ai/claude-code`

No other dependencies (dotenv is the only npm package).
