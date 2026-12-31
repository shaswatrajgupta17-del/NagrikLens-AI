# NagrikLens AI

**Live application:** https://nagriklens-ai.hatchable.site  
**Hatchable release:** v32 · 31 December 2026

NagrikLens AI is an independent Pune-focused civic-intelligence prototype. It helps residents record local issues, gives municipal teams a permission-scoped workflow to manage requests, and surfaces evidence-backed locations that may deserve field inspection.

It is **not affiliated with or endorsed by Pune Municipal Corporation or any government body**. Reports submitted here are NagrikLens records and are not automatically filed with PMC.

## Citizen platform
- Location-aware civic issue reporting with ward and neighbourhood selection, map pinning, and optional photo/video evidence.
- Public issue board with category, status, priority, ward, date, and proximity filters.
- Personal complaint history, public status timeline, moderated comments, and resolution feedback.
- Issue support, follow, and still-happening re-report actions.
- Ward overview, public analytics, verified representative directory, notifications, and profile preferences.
- WardQuest community missions with field evidence, human review, points, and badges.
- City-wide or ward-specific community challenges with time windows, approved field-check targets, and one-time bonus-point rewards.

## Municipal operations workspace
- Role-scoped 311 intake and complaint inbox.
- Department, ward, and staff assignment with configurable routing rules.
- Work orders, field updates, evidence attachments, and status tracking.
- SLA acknowledgement and resolution targets, overdue scans, and configurable escalation rules.
- Duplicate review, spatial hotspots, evidence ranking, and staff-only AI intelligence views.
- Administration for departments, staff roles, categories, public contacts, integrations, and moderation.

Staff-only routes require an authorised municipal role. Public pages do not expose internal staff controls or private case notes.

## Evidence and AI safeguards
- Explainable candidate prioritisation combines independent evidence, severity, spatial proximity, recency, and neighbourhood reporting coverage.
- Text category suggestions use a small synthetic training set and are uncalibrated; users can change the suggested category.
- Duplicate detection is a review aid, not an automatic determination that two complaints are the same issue.
- Synthetic demo observations are excluded from operational candidate ranking and public operational maps.
- Prototype evaluation uses configured ground-truth records and the same top-five inspection budget for both methods. It is not field-validated or a measured municipal outcome.
- AI suggestions remain subject to human verification before operational action.

## Data and external integrations
The project includes Pune ward and neighbourhood reference assets. These are reference geography, not proof of live municipal connectivity.

The report form can label a source channel as Sahaaya app, WhatsApp, or Helpline. Those labels do not establish a live WhatsApp webhook, telephony connection, or PMC integration. No official complaint is automatically submitted to PMC.

Photo classification uses OpenAI vision when a valid key is configured securely in Hatchable Setup. Never commit credentials or user-submitted production data to this repository.

## Architecture
- **Frontend:** HTML, CSS, and vanilla JavaScript; Leaflet and OpenStreetMap.
- **Backend:** Hatchable serverless API functions.
- **Database:** Hatchable-managed PostgreSQL with ordered SQL migrations.
- **Intelligence:** Explainable JavaScript utilities for text similarity, distance, clustering, candidate ranking, and evaluation.
- **Authentication:** Hatchable app authentication with role-gated municipal operations.

## Project structure
```
api/           Serverless API routes
lib/           Shared civic, SLA, and intelligence utilities
migrations/    Ordered PostgreSQL schema migrations
public/        Citizen and municipal web interfaces, styles, and map assets
seed.sql       Demonstration seed records
hatchable.toml Platform and scheduled-job configuration
```

## Run and deploy
This source snapshot uses the Hatchable runtime and SDK. The backend and PostgreSQL database require a Hatchable project; GitHub Pages alone cannot run the application. Configure provider credentials in Hatchable's secure Setup page, apply the migrations through the platform, and deploy there.

## Security
Do not commit API keys, private keys, database credentials, or user-submitted production data. Keep provider secrets in platform-managed secret settings. Review role permissions and SQL row-scope filters before enabling production municipal workflows.

## License
No license has been granted yet. All rights are reserved unless a license is added to this repository.
