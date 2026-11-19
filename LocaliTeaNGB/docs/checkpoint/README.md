# Progress check submission

Submit:

1. Your real Markdown execution trace, exported from the Travel Research page after a successful live model-selected tool run. See RESEARCH-AGENT-SETUP.md. There is intentionally no fabricated execution trace in this package.
2. architecture.png or architecture.svg. Solid blue components are implemented; dashed components are planned. Source is architecture.dot.
3. progress-summary.md, reviewed and updated after your live run.

Six evaluation prompts are in evaluation-prompts.md. Development verification and its limitations are recorded in verification.md.

The implementation flag checkpointEvidence checks for a live-mode run, a successful tool result and a final model response. It is not a guarantee that the model interpreted the data correctly. Review the actual selected arguments, observation, answer and source before submission.
