# NagrikLens AI

**Live application:** https://nagriklens-ai.hatchable.site

A civic-intelligence prototype for surfacing overlooked urban sanitation and infrastructure issues and supporting more equitable neighbourhood inspection.

## Features

- Citizen issue reporting for waste, drainage, roads and streetlights.
- Map-based exploration of ward and neighbourhood reports.
- Explainable candidate prioritisation using independent evidence, severity, spatial proximity and neighbourhood reporting coverage.
- TF-IDF + Logistic Regression issue-category suggestions, with synthetic training data and mandatory human approval.
- Duplicate complaint grouping, similarity review and a reviewed-group workflow.
- Spatial hotspot clustering across citizen reports and field observations.
- WardQuest missions: Blind Spot Inspection, Duplicate Detective and Sanitation Scout; start, confirm, not-found and revisit outcomes.
- Field rewards, low-reporting-access bonus points, badges and resolution-confirmation bonus points.
- Reports-only versus NagrikLens evaluation using a shared top-five inspection budget, Recall@K, Precision@K and neighbourhood coverage-gap metrics.
- Scenario JSON export with contact details and free-text descriptions excluded; admin-only scenario import.
- Impact and coverage insights, including a clearly labelled simulated evaluation.
- Optional photo upload and AI-assisted image category suggestions (requires an OpenAI key configured in the Hatchable project).
- Contact and feedback form, plus light/dark theme.

## New Round 2 API routes

- `GET /api/analysis` — rankings, duplicate groups, spatial clusters and evaluation bundle.
- `POST /api/classify` — category suggestion; the user must approve it.
- `POST /api/duplicate-review` — mark a duplicate group reviewed.
- `POST /api/resolve` — record resolution evidence and award the resolution bonus.
- `GET /api/scenario-export` — export non-contact, non-free-text scenario records.
- `POST /api/scenario-import` — admin-only import of validated, non-identifiable records.

## Architecture

- **Frontend:** HTML, CSS and vanilla JavaScript; Leaflet with OpenStreetMap.
- **Backend:** Hatchable serverless API routes.
- **Database:** Hatchable-managed PostgreSQL, with SQL migrations in `migrations/`.
- **Intelligence:** Explainable JavaScript heuristics (keyword classification, Jaccard text similarity, Haversine distance, spatial clustering and coverage-aware ranking).

## Project structure

```
api/           API endpoints (reports, dashboard, missions, verification, contact)
lib/           Civic issue intelligence and ranking utilities
migrations/    PostgreSQL schema migrations
public/        Browser application, styles, map data and SEO assets
seed.sql       Demonstration seed records
hatchable.toml Hatchable AI capability declaration
```

## Prototype and data notes

- This is an independent prototype; it is **not affiliated with or endorsed by Pune Municipal Corporation or any government body**.
- Ward/neighbourhood reference assets are included for Pune exploration, but `seed.sql` contains demonstration records and should not be interpreted as verified live PMC data.
- Prioritisation is heuristic and explainable, not a custom-trained machine-learning model.
- Impact evaluation includes simulated ground-truth comparisons; it is not a measured municipal outcome.
- Photo AI analysis requires a valid OpenAI key configured securely in Hatchable. Never commit API keys or credentials.
- The live application runs on Hatchable because its API and PostgreSQL database depend on Hatchable services. GitHub hosts this source repository; GitHub Pages alone will not run the backend.

## Run and deploy

This repository is the source snapshot for the live Hatchable project. To run it with the same backend behaviour, create/configure a Hatchable project, apply the SQL migrations in order, configure required credentials in the platform's secure settings, and deploy the project there. The source uses the Hatchable runtime and its `hatchable` SDK, so it is not a standalone static site.

## Security

Do not commit secrets, private keys, database credentials, or user-submitted production data. Use platform-managed secret settings for credentials.

## License

No license has been granted yet. All rights are reserved unless a license is added to this repository.
