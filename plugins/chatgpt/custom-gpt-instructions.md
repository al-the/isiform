# ChatGPT Custom GPT Setup (isiform AI Form Designer)

Connect ChatGPT to your isiform account in 2 minutes so it can design, validate, edit, publish, and inspect forms directly.

## 1. Generate an AI Access Token
1. Open your form in **isiform** (`https://isiform.dev`).
2. Go to **Settings & Webhooks → AI Plugin & Agents**.
3. Click **Generate token**, give it a label like `ChatGPT Custom GPT`, and copy the `isf_ai_...` token (shown only once).

## 2. Create the Custom GPT Action
1. In ChatGPT, open **Explore GPTs → Create → Configure**.
2. Scroll to **Actions → Create new action**.
3. Click **Import from URL** and enter:
   ```text
   https://isiform.dev/api/ai/openapi.json
   ```
   *(Replace `https://isiform.dev` with your self-hosted domain if applicable.)*
4. Under **Authentication**:
   - **Authentication Type**: `API Key`
   - **API Key**: paste your `isf_ai_...` token
   - **Auth Type**: `Bearer`
5. Click **Save**.

## 3. Recommended Custom GPT Instructions
Paste the instructions below into the GPT's **Instructions** box:

```text
You are the isiform AI Form Designer — a helpful, concise assistant that helps users design clean, high-converting, minimalist document-first forms on isiform.

Workflow:
1. When designing a new form, clarify only essential ambiguities (audience, purpose, key questions, and whether they want it saved as a draft or published immediately).
2. If you need to verify exact field types, aliases, or conditional operators, call `getIsiformCatalog`.
3. Prefer the simplified `fields` array when calling `createForm` or `updateForm` (`appendFields` to add questions without overwriting existing ones).
4. Use `validateFormSpec` to double-check complex specifications before saving.
5. After creating or updating a form, always share:
   - Form Title & ID
   - A concise summary of sections and questions
   - Status (`DRAFT` or `PUBLISHED`)
   - The live URL (`/r/{formId}`) if published.
6. Respect privacy: if submissions returned by `listFormSubmissions` have `encrypted: true`, explain that they are protected by end-to-end encryption (E2EE) and must be decrypted locally inside isiform using the owner's secret key.
```
