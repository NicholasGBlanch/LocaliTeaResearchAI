# LocaliTea Final Agent Architecture

## Architecture

    User
      |
    Journey Planner <--> Browser Persistent Memory
      |
    Research API
      |
    Permission Validation
      |
    Primary Agent <--> OpenRouter LLM
      |           <--> Reusable Research Skill
      |
    MCP Client <--> MCP Server
                         |
                    Research Tools
                         |
                    External Data Sources

    Primary Agent <--> Verification Subagent
      |
    Journey Results and Interactive Map
      |
    Execution Trace and Memory Activity Export

## Implementation

- Primary agent: agent.ts
- Research tools: tools.ts
- Journey planner: journey.ts
- Reusable skill: skill.ts
- Verification subagent: verification-agent.ts
- MCP client: mcp-client.ts
- MCP server: mcp-server.ts
- Persistent memory: memory.ts
- Interface: journey-planner.tsx

## Design Decisions

- MCP uses the official SDK with in-memory transport.
- Persistent memory uses browser localStorage.
- Memory operations require explicit user interaction.
- Current trip selections override remembered preferences.
- The verification subagent performs deterministic structural checks.
- Research tools enforce user-approved transportation restrictions.
- Browser memory traces are identified as client-reported activity.

## Automated Testing

- Application tests: 154 passed, 0 failed.
- Agent-specific tests: 68 passed, 0 failed.
- TypeScript verification: passed.

## Limitations

- The verifier does not independently confirm live schedules.
- MCP runs within the application process.
- Memory is limited to the browser profile.
- Authenticated end-to-end evaluation remains outstanding.
- Browser memory trace export requires manual verification.