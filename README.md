# NagrikLens AI

**Live application:** https://nagriklens-ai.hatchable.site

A Pune-focused civic-intelligence prototype for surfacing overlooked urban sanitation and infrastructure issues and supporting more equitable neighbourhood inspection.

## Features

- Citizen issue reporting for waste, drainage, roads, streetlights and other civic concerns.
- Pune ward and neighbourhood selectors with a Leaflet/OpenStreetMap map.
- Explainable inspection-candidate prioritisation using independent evidence, severity, spatial proximity and neighbourhood reporting coverage.
- TF-IDF + Logistic Regression issue-category suggestions trained on a small synthetic phrase set; human approval is required.
- Duplicate Detective: groups reports only when category, text similarity, time window and geographic proximity agree; duplicate groups can be marked reviewed.
- Spatial hotspot clustering across citizen reports and field observations.
- WardQuest missions: Blind Spot Inspection, Duplicate Detective and Sanitation Scout, with start, confirmed, not-found and revisit outcomes.
- Persisted mission points, badges and resolution-confirmation bonus points.
- Reports-only versus NagrikLens evaluation using the same top-five inspection budget, recall, precision and neighbourhood coverage metrics.
- Privacy-safe scenario JSON export and owner/admin-only scenario import through the Impact & Insights workbench.
- Atomic scenario imports: all records are validated before a single database transaction; repeated imports skip existing report codes and observations.
- Contact and feedback form, light/dark theme and Pune ward directory download.

## Scenario import and export

Open **Impact & Insights** to export a NagrikLens scenario JSON file or import one.

- Import is restricted to the Hatchable project owner or an admin collaborator.
- Import validates categories, ward/neighbourhood relationships, coordinates, sizes, and privacy-sensitive text before writing.
- Valid reports and observations are committed together. If a record is invalid, the entire transaction is rejected.
- Re-importing a file skips existing report codes and matching observations.
- Exports exclude contact messages, personal names, email addresses, report descriptions and inspection notes. When importing a privacy-safe export, omitted descriptions and notes are restored as neutral placeholders.
- Mission history is included in an export for reference, but is not recreated as active missions during import. This avoids restoring stale assignments or rewards.

## Reporting channels and integrations

The report form can label a report as received through Sahaaya app, WhatsApp or Helpline. These are source labels only. There is currently no live WhatsApp Business webhook, Helpline/telephony integration, or PMC complaint-submission integration. NagrikLens does not automatically file an official municipal complaint.

## Photo AI

The report form accepts JPG, PNG and WebP images up to 8 MB. Optional photo classification uses OpenAI vision and requires an OpenAI key configured securely in the Hatchable project Setup page. The current project has no OpenAI key configured, so photo upload/storage can work but AI photo analysis remains unavailable until the owner adds a key. Never commit API keys or credentials.

## API routes

- `GET /api/dashboard` — dashboard statistics, reports, ward and neighbourhood data.
- `GET /api/reports`, `POST /api/reports` — list and submit citizen reports.
- `POST /api/classify` — text category suggestion.
- `GET /api/analysis` — rankings, duplicate groups, spatial clusters and evaluation bundle.
- `POST /api/duplicate-review` — mark a duplicate group reviewed.
- `GET /api/missions`, `POST /api/missions`, `PATCH /api/missions` — WardQuest mission lifecycle.
- `POST /api/verify` — record inspection outcome.
- `POST /api/resolve` — record resolution evidence and award the resolution bonus.
- `POST /api/contact` — save project feedback.
- `GET /api/scenario-export` — export privacy-safe scenario JSON.
- `POST /api/scenario-import` — admin-only atomic scenario import.

## Architecture

- **Frontend:** HTML, CSS and vanilla JavaScript; Leaflet with OpenStreetMap.
- **Backend:** Hatchable serverless API routes.
- **Database:** Hatchable-managed PostgreSQL, with SQL migrations in `migrations/`.
- **Intelligence:** Explainable JavaScript utilities for text similarity, distance, spatial clustering and coverage-aware ranking.

## Project structure

```
api/           API endpoints for reporting, analysis, missions and contact
lib/           Civic issue intelligence, classification and ranking utilities
migrations/    PostgreSQL schema migrations
public/        Browser application, styles, map data and SEO assets
seed.sql       Demonstration seed records
hatchable.toml Hatchable AI capability declaration
```

## Prototype and data notes

- This is an independent prototype; it is **not affiliated with or endorsed by Pune Municipal Corporation or any government body**.
- Ward/neighbourhood reference assets are included for Pune exploration, but seeded observations and ground-truth entries are demonstration data and are not verified live PMC records.
- Prioritisation is heuristic and explainable, not a custom-trained machine-learning model.
- Text classification uses a small synthetic training set and uncalibrated confidence scores. Human review is required.
- Impact evaluation includes simulated ground-truth comparisons; it is not a measured municipal outcome.
- Duplicate detection is a review aid, not an automated determination that two complaints are the same issue.
- The live application runs on Hatchable because its API and PostgreSQL database depend on Hatchable services. GitHub hosts this source repository; GitHub Pages alone will not run the backend.

## Run and deploy

This repository is the source snapshot for the live Hatchable project. To run it with the same backend behaviour, create/configure a Hatchable project, apply the SQL migrations in order, configure required credentials in the platform's secure Setup page, and deploy it there. The source uses the Hatchable runtime and its `hatchable` SDK, so it is not a standalone static site.

## Security

Do not commit secrets, private keys, database credentials, or user-submitted production data. Use platform-managed secret settings for credentials.

## License

No license has been granted yet. All rights are reserved unless a license is added to this repository.
