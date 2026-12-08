# Globe-ESF

Globe-ESF is a study-abroad explorer inspired by Canada-CAD. It provides a world map, destination guides, program and funding search, publisher updates, a browser-local study profile and application shortlist, and a study assistant.

## Run locally

Install Node.js 22+ and run `npm ci`, `npm run check`, and `npm start`. Open http://localhost:3000.

## Coverage and sources

- `catalog.mjs` contains 18 starter destinations, 25 graduate program or departmental listings, and 12 scholarship entries. The world map shows country outlines and highlights the supported destinations. The map uses Natural Earth outlines distributed through [world-atlas](https://github.com/topojson/world-atlas).
- Program and funding cards point to public university and provider pages. Use those sources for fees, admissions eligibility, application dates, and faculty recruiting. Country guide options include the local currency and links to immigration authorities.
- The news collector reads the fixed publisher feeds in `server.mjs` at startup and every 30 minutes while the service is running. It deduplicates articles and retains the previous successful result in memory when a source is temporarily unavailable. It does not refresh the program catalogue.
- The Study Assistant can search the directory, match scholarship schemes, and draft supervisor outreach. Questions and retrieved public source information may be sent to Groq when configured. The app stores shortlist items, notes, and preferences in the current browser. There are no server-side accounts or shared posts in this release.

## Hosting

On a Node web host, use `npm ci && npm run check` as the build command and `npm start` as the start command. The server listens on `PORT` (default 3000) and exposes `/healthz`.

Set optional `GROQ_API_KEY` as a server environment secret to enable model-generated replies. `GROQ_MODEL` overrides the default model. Directory responses are available without a key. Set `DISABLE_FEED=1` for offline testing.
