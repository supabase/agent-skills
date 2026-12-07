# Skill Feedback

Use this when the user reports that the skill gave incorrect guidance, is missing information, or could be improved. This is about the skill (agent instructions), not about Supabase the product.

## Steps

1. **Ask permission** — Ask the user if they'd like to submit feedback to the skill maintainers. If they decline, move on.

2. **Search for an existing report.** Search open issues in `supabase/agent-skills` using the affected reference, command, or error as keywords. Use `gh issue list --repo supabase/agent-skills --state open --search "<keywords>"` or the [GitHub issue search](https://github.com/supabase/agent-skills/issues). Read likely matches. If an issue already reports the same problem, share its URL and stop. If you cannot complete the search, share the search link and stop.

3. **Draft the issue** — Use the template at [assets/feedback-issue-template.md](../assets/feedback-issue-template.md) to structure the feedback. Fill in the fields based on the conversation. Always identify which specific reference file and section caused the problem.

4. **Submit** — Create a GitHub Issue on the `supabase/agent-skills` repository using the draft as the issue body. The title must follow this format: `user-feedback: <summary of the problem>`.

5. **Share the result** — Share the issue URL with the user after submission. If submission fails, give the user this link to create the issue manually:

```
https://github.com/supabase/agent-skills/issues/new
```
