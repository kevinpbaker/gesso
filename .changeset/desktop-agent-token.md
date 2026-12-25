---
'create-gesso-app': patch
---

A desktop application made from the Electrobun template no longer answers any program on the machine that finds its agent server. The template started that server in every build, released ones included, with no token, so another program could read the application's channels and send their commands. It now starts in a development build only (`hutch run dev`), and answers only requests that carry a token made for that install and kept in the application's data folder. **This changes how an agent connects to a new project**: the line the main process prints now carries the token, and a build made with `hutch run build` serves no agents until the application offers it.

Applications already made from the template keep the old code, because it is in their own `src/main/index.ts`. To bring one up to date, take `src/main/agent.ts` from the template, and call `startAgent` where `serveDesktopAgent` is called. [Agents in a desktop app](https://gesso-docs.vercel.app/structure/agents-on-the-desktop#who-may-connect) shows how.
