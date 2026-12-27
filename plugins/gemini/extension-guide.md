# Gemini Integration Guide (isiform AI Form Designer)

Connect **Gemini Connected Apps (Custom MCP / Dev Mode)**, **Gemini CLI**, **Google Antigravity**, or the **Gemini API (`@google/genai`)** to isiform.

## Option A: Gemini Connected Apps (Recommended — OAuth 2.1)

isiform implements standard **OAuth 2.1 + PKCE (`S256`) + RFC 9728 / RFC 8414 / RFC 7591** metadata discovery so Gemini Connected Apps can authenticate natively without manual bearer headers.

### Standard Custom Connector Setup
1. In **Gemini**, open **Connectors → `+ Custom`**.
2. Enter the MCP Server URL:
   ```text
   https://isiform.dev/api/ai/mcp
   ```
   *(Replace `https://isiform.dev` with your self-hosted domain if applicable.)*
3. Click **Next**. Gemini discovers isiform's OAuth 2.1 endpoints (`/.well-known/oauth-protected-resource` and `/.well-known/oauth-authorization-server`) automatically and opens the isiform consent screen (`/oauth/authorize`).
4. Sign in with Google, review the requested scopes (`forms:read`, `forms:write`, `submissions:read`), and click **Allow access**.

### Gemini Dev Mode — Additional Settings (Optional Pre-Registered Client)
If you prefer to supply a pre-registered OAuth Client ID & Secret under **Additional settings → Show more**:
1. Open **isiform → Settings → AI Plugin & Agents → Gemini Connected Apps**.
2. Under **OAuth Clients (Gemini Dev Mode)**, create a client (the default callback list includes standard Google / Gemini OAuth redirect URIs, and you can add your own HTTPS redirect URI).
3. Copy the **Client ID** and one-time **Client Secret** into Gemini's **Additional settings** fields, then click **Next**.

You can revoke any connected Gemini session or OAuth client at any time in **Settings → AI Plugin & Agents**.

---

## Option B: Gemini CLI & Antigravity (MCP)

Add the following to your Gemini CLI `~/.gemini/settings.json` (or your MCP client config):

### Remote HTTP MCP (OAuth 2.1 or Personal Token)
Modern MCP clients that support OAuth 2.1 can connect with just the URL:
```json
{
  "mcpServers": {
    "isiform": {
      "httpUrl": "https://isiform.dev/api/ai/mcp"
    }
  }
}
```

Or authenticate directly with a personal AI access token (`isf_ai_...`):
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

---

## Option C: Gemini API Function Calling (`@google/genai`)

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
