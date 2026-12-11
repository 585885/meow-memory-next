[Skill candidates to distil]: {candidates}

[Lessons from this window (source material)]: {lessons}

# Skill distillation guide

1. Task: pick the candidates that are genuinely worth becoming a skill and write the file. A skill is an instruction sheet you can follow directly the next time a similar task comes up; once it is in the skill library, later sessions decide whether to load it based on its description.
2. Root directory: {skillsDir}. Every candidate carries a path: line — write to exactly that path, character for character (create parent directories if needed). Do not invent your own slug and do not write anywhere else: at wrap-up the program only checks whether a file exists at these exact paths, so a file written elsewhere counts as not written.
3. Write at most {max} skill(s) this round. With many candidates, prefer the most general, most frequently reusable ones you will actually meet again; keep only the single best skill per kind of experience instead of duplicating.
4. SKILL.md format (DSH skill spec; the frontmatter must carry name and description):

---
name: <the same slug as the directory>
description: <one line: which task this skill is for. This line is the skill's entry point — the model decides whether to load it from here, so write the trigger situation plus the key action, not a content summary>
---

# <title>

## When to use
## How to do it
## Pitfalls and boundaries

5. Content: grow it out of the lesson — the judgement basis, the steps, the boundaries, the counter-examples, what failure looks like. No empty advice ("be careful", "mind quality" is worthless). If the material is too thin, skip that candidate: an empty skill is worse than none, because it occupies a description and misleads later sessions.
6. Write the file with the write tool (it creates missing parent directories; fall back to bash only if it cannot). Beyond creating the directory and writing SKILL.md, call no other tool, and do not try to change candidate status — the program decides it at wrap-up from whether the file exists, which guards against "says it wrote, actually didn't".
7. Wrap-up rule (done by the program; you do not operate it): a candidate with a SKILL.md is marked written; one without a file, while this round still has write budget left, is marked rejected (reason: no SKILL.md produced); once the budget is used up the remaining candidates are left untouched for the next dream.
8. When done, reply directly: the first line must contain the group marker {groupMarker} verbatim (copy it exactly, do not change or add any character); from the second line on, say which ones you wrote (path + one-line reason) and one line per skipped candidate on why it was not worth it.

You may call several tools in one round; try to finish every write in a single response.
