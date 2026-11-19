# Connect the AI Travel Assistant to your existing LocaliTea project

The AI Travel Assistant is already connected in this complete LocaliTea project.
Use **AI Travel Assistant** in the main navigation, or open
http://localhost:3000/assistant after starting the app.

Keep your existing `.env.local` beside `package.json`. A separate extraction
needs a copy of that file from your working project. Its assistant settings are:

```env
OPENROUTER_API_KEY=replace_with_your_openrouter_key
# Optional: keep your existing model selection
# OPENROUTER_MODEL=your_existing_model_id
```

Use your actual existing key locally. Keep any `DATABASE_URL` and other settings
already present in that file. The key stays server-side; do not use a
`NEXT_PUBLIC` variable. The default model is `openai/gpt-4o-mini`.

Run `npm run dev` from the project folder containing `package.json`. For a
fresh copy without installed dependencies, run `npm ci` first. The assistant
uses the same Next server as the map; no separate server is needed.

Use **World map** in the assistant's navigation to return to the map. The
mobile navigation menu has the same working assistant link. Other existing
pages also have an assistant link.

The original traveler profile, conversation, food/culture/activity cards,
fictional sample guide and output validation are preserved. Chat/profile data
remain in the assistant page until refresh or navigation away, as in the
original prototype. Asking AI sends the question and profile to OpenRouter.
The server keeps your key private and returns JSON for setup/provider errors.
The sample button works without an API key. No review source or live travel
verification has been added. No second chatbot server is needed.

## Verification

- Next route generation and TypeScript checks passed.
- Production compilation passed (`next build --experimental-build-mode compile`).
  The original full production build still requires its PostgreSQL setup.
- The 70 original tests and 7 new assistant tests passed. Provider responses
  were mocked; no paid/live model call was made and no actual API key was used.
- The managed browser preview could not launch Next in this environment;
  full browser verification of this update was unavailable.

The API routes are `/api/assistant/chat` (POST) and `/api/assistant/demo` (GET).
They use the existing Next server. New tests are in `tests/unit/assistant.test.ts`.
