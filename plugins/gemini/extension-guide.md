# Gemini Integration Guide (isiform AI Form Designer)

Connect **Gemini CLI**, **Google Antigravity**, or **Gemini API (`@google/genai` / `google-genai`)** to isiform.

## Option A: Gemini CLI & Antigravity (MCP)

Add the following to your Gemini CLI `~/.gemini/settings.json` (or your MCP client config):

### Remote HTTP MCP (No local Node script required)
```json
{
  "mcpServers": {
    "isiform": {
      "httpUrl": "https://isiform.dev/api/ai/mcp",
      "headers": {
        "Authorization": "Bearer isf_ai_YOUR_TOKEN"
      }
    }
  }
}
```

### Local stdio MCP Bridge
```json
{
  "mcpServers": {
    "isiform": {
      "command": "node",
      "args": ["/path/to/isiform/plugins/mcp-server/index.js"],
      "env": {
        "ISIFORM_API_URL": "https://isiform.dev",
        "ISIFORM_API_KEY": "isf_ai_YOUR_TOKEN"
      }
    }
  }
}
```

## Option B: Gemini API Function Calling (`@google/genai`)

Import the declarations from [`gemini-tools.json`](./gemini-tools.json) and pass them to Gemini as `tools: [{ functionDeclarations }]`, then forward each `functionCall` to the matching `/api/ai/v1/*` REST endpoint using `Authorization: Bearer isf_ai_YOUR_TOKEN`.

```js
import fs from 'node:fs';
import { GoogleGenAI } from '@google/genai';

const tools = JSON.parse(fs.readFileSync('./plugins/gemini/gemini-tools.json', 'utf8'));
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const response = await ai.models.generateContent({
  model: 'gemini-2.5-flash',
  contents: 'Create a short Event RSVP form with name, email, attendance yes/no, and dietary notes.',
  config: {
    tools: [{ functionDeclarations: tools.functionDeclarations }],
    systemInstruction: 'You are a helpful isiform form designer.',
  },
});
```
