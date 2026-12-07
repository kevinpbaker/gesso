---
'gesso-framework': minor
---

`tokens_view` finds the token for a value. Give it `find` with a `fontFamily`, `fontSize`, `fontWeight`, `lineHeight`, `color`, `spacing` or `radius`, and it answers with the tokens that match, nearest first, instead of the whole theme. A `lineHeight` under 4 is a multiple of the font size. An agent that copied a screen from code had to read every token to find the one for `14px` or `#3B82F6`, as the agent building Mockz's sign-up mocks did.
