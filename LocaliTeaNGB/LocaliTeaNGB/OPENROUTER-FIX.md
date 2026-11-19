# OpenRouter routing fix for LocaliTea

This patch changes the model request, not just its displayed error.

The original research request sent parallel_tool_calls=false and required every requested parameter to be supported. In the checked OpenRouter GPT-4o-mini endpoint catalogue, the OpenAI endpoint supports tools, tool_choice and max_tokens but does not advertise parallel_tool_calls. Requiring that optional field can exclude the only tool-capable endpoint.

The patched request removes parallel_tool_calls and temperature. It keeps tools and tool_choice plus require_parameters=true, so it still requires actual tool support. The application already handles multiple returned tool calls sequentially with the same total call budget.

The research agent now uses OPENROUTER_AGENT_MODEL, or openai/gpt-4o-mini by default. It no longer inherits OPENROUTER_MODEL from the older culture assistant, which may select a non-tool model. An explicit research-model setting is preserved. No alternate model or account privacy policy is silently selected.

## Apply

1. Stop LocaliTea's development server with Ctrl+C.
2. Extract the contents of this ZIP into C:\Users\nicho\Downloads\LocaliTeaNGB, merging the src and tests folders and replacing matching files. The ZIP contains only updated source files, tests and these instructions.
3. Keep your existing .env.local and API key. If OPENROUTER_AGENT_MODEL is present, use the value openai/gpt-4o-mini for the initial test. If it is absent, the patched default already selects that model.
4. Run npm run dev. No npm install, npm ci, or node_modules deletion is needed for this patch.
5. Open http://localhost:3000/research-agent and run the Zurich location example.

The agent.configuration trace event identifies this patch as version 1.1.0. If your account still excludes all eligible providers or the explicit model is invalid, the response now distinguishes those cases rather than suggesting that you reinstall dependencies.

## Verification

- 14 research-agent tests passed, including regression checks for request parameters and model selection.
- Changed agent files passed ESLint.
- Route generation and TypeScript checks passed.
- Public OpenRouter endpoint metadata was checked for compatible parameters.
- No authenticated live model request was possible without your local key. A successful request on your account is not claimed. Provider availability and account routing settings can still affect the result.

No dependencies, API keys, environment files, map assets or stored trip data are included or changed.
