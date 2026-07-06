# AI Prompt History

> The App Dev Lab guidelines (**Section 2 · Prompt History Submission**) require this file. It is a **living document**: add one entry each time you use an AI tool while building, in date order.

**Log each real AI interaction as it happens.** Keep it short and honest:

- Log what actually happened. Do not make up or polish prompts to look better.
- Keep excerpts short. Do not paste whole chats — just the part that matters.
- Show real work, including times you fixed a prompt, debugged an error, or rewrote AI code.
- A missing history can lower your score, add viva questions, or (in bad cases) get the work rejected.

**Entry format** (copy this for each new entry):

```
### [YYYY-MM-DD] Module/Feature — short title
- **Prompt used:** the actual prompt you gave the AI
- **AI response summary:** the useful part of what it produced (not the full output)
- **Your understanding / modification:** what you understood, changed, or improved after
```

---

## Entries

### [2026-07-03] Project planning & documentation — restructuring the design docs
- **Prompt used:** *(your own words — roughly)* "I'm building a personal money-tracker web app for my college App Dev Lab project. Review my existing `docs/` folder, tell me if the files are shallow or repetitive, and restructure them into concrete, useful docs. Also create the files my college requires."
- **AI response summary:** Found heavy duplication and filler in the original docs. Proposed a leaner set (vision, requirements, architecture, data model, API spec, RBAC) plus the college's initial report and AI-usage files. Compared two role models (advisor marketplace vs household) in detail. Drafted the new docs after decisions were made.
- **Your understanding / modification:** *(fill in your own words)* — e.g. "I chose the **advisor** role model for v1 and moved the household idea to v2. I decided to **defer product AI** features. I read each generated doc and confirmed the scope, the 14 entities, and the three roles match what I intend to build."

> Note: this entry is about **planning and documentation**, which is *not* a scored code component (see [ai_usage.md](ai_usage.md)). Keep it for transparency. Your *code* prompt-history starts once you begin building `client/` and `server/`.

---

### [YYYY-MM-DD] «Module/Feature» — «title»
- **Prompt used:**
- **AI response summary:**
- **Your understanding / modification:**

*(Copy the block above for each new AI interaction as you build. Good things to log honestly: TypeORM or config setup you needed help with, an error you debugged with AI, a snippet you asked it to explain, or boilerplate it generated that you then rewrote.)*
