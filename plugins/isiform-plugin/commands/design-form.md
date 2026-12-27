---
description: Design and save a new minimalist form in your isiform workspace
argument-hint: "[brief description of the form, audience, or questions]"
---

Design a clean, minimalist form on isiform for: $ARGUMENTS

Follow this workflow:
1. Call `isiform_get_catalog` if you need to check available block types or simplified `fields` aliases.
2. Propose a concise, high-converting structure with logical grouping and minimal required fields.
3. Validate the specification with `isiform_validate_form` if it includes multiple pages, tables, matrices, or branching logic.
4. Create the form as a **draft** using `isiform_create_form` (unless the user explicitly requested immediate publishing).
5. Return the form title, `formId`, a brief summary of questions, and ask if the user would like to refine anything or publish it live.
