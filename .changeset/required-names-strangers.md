---
'gesso-framework': patch
---

A tool call that leaves out a required key and sends keys the tool does not take now names them, with the tool's fields and where a key belongs: `input.files is required, and path, content are not expected; the fields are files, summary, request. path belongs inside files[…]: {files: [{path: …}]}.` It said only `input.files is required.`, which left an agent guessing.
