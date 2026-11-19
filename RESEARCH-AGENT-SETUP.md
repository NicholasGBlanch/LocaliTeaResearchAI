# LocaliTea Travel Research setup

The current update adds a Switzerland-bound trip form and organized transport cards to the Travel Research page. See TRANSPORT-TOGGLES-AND-MAP.md for the latest strict mode switches and map overlay, and SWISS-JOURNEY-PLANNER-SETUP.md for installation, assumptions, data sources and limitations.

Use http://localhost:3000/research-agent after running npm run dev from the existing LocaliTea folder containing package.json and .env.local. Keep your existing OPENROUTER_API_KEY; no new flight API key or dependency installation is required for the search-link version.

The basic research chat is available under Ask a separate research question. Both flows support Markdown and JSON trace downloads. The diagram and checkpoint notes are in docs/checkpoint.

For terminal trace capture:

```powershell
npm run agent:trace -- --allow-external "Find Zurich, Switzerland, and identify its coordinates and time zone for my travel plan."
```

This uses the real configured provider and saves traces under tmp/agent-traces. Fixture tests are not execution evidence. To test the trip form, enter your cities/date/preference in the page and export its actual trace after a successful run.
