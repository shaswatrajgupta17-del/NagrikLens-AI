# NagrikLens AI

**An evidence-led civic intelligence and issue-management platform for Pune, India.**

[![Live application](https://img.shields.io/badge/Live-Application-ff4d00)](https://nagriklens-ai.hatchable.site) [![Release](https://img.shields.io/badge/Release-v45-111111)](https://nagriklens-ai.hatchable.site) [![Platform](https://img.shields.io/badge/Runtime-Hatchable-111111)](https://hatchable.com/)

**Live demo:** https://nagriklens-ai.hatchable.site  
**Source repository:** https://github.com/shaswatrajgupta17-del/NagrikLens-AI  
**Current release:** v45

## Application Preview

<p align="center">
  <img src="https://github.com/user-attachments/assets/bc8174fc-41ca-451c-85e0-9cb9f1d9e33c" alt="NagrikLens AI civic services and staff workspace dashboard" width="100%">
</p>

* NagrikLens AI dashboard showing the citizen services navigation, staff workspace, civic overview, operational metrics, neighbourhood reports, and Pune ward directory.

## 1. Project overview

NagrikLens AI is an independent civic-tech prototype designed to help residents document local civic problems and help authorised municipal teams organise, prioritise, assign, inspect, and track service requests. It brings citizen reporting, geographic context, operational workflows, and explainable decision-support into one platform.

The project addresses a practical coordination problem: civic observations can be fragmented across channels, lack consistent location and evidence, be difficult to prioritise, and provide limited visibility into what happens after a complaint is submitted. NagrikLens provides a structured digital workflow from resident report to staff review and field work, while keeping staff-only operational records behind role-based access checks.

> **Important scope statement:** NagrikLens AI is an independent prototype. It is not affiliated with, endorsed by, or operated by Pune Municipal Corporation (PMC) or any government body. Submissions made in this application are NagrikLens records; they are not automatically filed with PMC or any other authority.

## 2. Key objectives

- Make it easier for residents to submit location-aware civic issue reports with supporting evidence.
- Improve discoverability of reported issues through map, ward, category, status, priority, and proximity views.
- Provide a traceable operational workflow for authorised staff, from request intake to work-order completion and verification.
- Support more transparent resident updates while protecting private staff notes and internal evidence.
- Use explainable signals and AI-assisted suggestions as decision support, not as a replacement for human judgement.
- Encourage verified community participation through WardQuest missions and community challenges.

## 3. Features

### Citizen services

- **Issue reporting:** structured issue submission with category, description, location, ward/neighbourhood context, and optional photo/video evidence where supported by the form.
- **Explore issues:** public issue discovery with search and filters such as category, status, priority, ward, date, and proximity.
- **Live city map:** map-based view of reports and available geographic intelligence layers, with simulated/demo observations distinguished from operational records.
- **My complaints:** personal request history and resident-facing status information.
- **Issue engagement:** support, follow, and re-report actions for issues that are still occurring.
- **Ward information:** ward-level overview and neighbourhood context.
- **Impact analytics:** public aggregate views of records available in the NagrikLens prototype.
- **Account and notifications:** profile preferences and in-app notifications.
- **Resolution feedback:** resident feedback on a reported resolution.

### WardQuest and community participation

- Field missions residents can accept and submit with an outcome, note, and evidence photograph.
- Human review of field submissions by authorised staff.
- Review outcomes, correction requests, and controlled resubmission when changes are requested.
- Points and badges for eligible approved submissions.
- Community challenges with a defined time window, participation, approved field-check targets, and one-time rewards.

### Staff workspace

Staff workspace features are available only to signed-in users with the required municipal staff roles and operational scope.

- **311 request inbox:** staff-facing request intake and case review.
- **Assignment and routing:** department, ward, staff, and configurable routing-rule support.
- **Work orders:** create and manage work orders linked to citizen requests, assign eligible personnel, record progress, and manage permitted status transitions.
- **Field evidence:** upload before/during/after work evidence; completion verification requires the configured after-evidence condition.
- **SLA and escalation:** configurable acknowledgement/resolution targets, overdue scans, and escalation rules.
- **AI intelligence:** staff-facing prioritisation and geographic intelligence views.
- **Administration:** manage supported departments, staff roles, categories, service targets, escalation settings, public contact information, and integration configuration.
- **Auditability:** operational actions and key workflow decisions are recorded through audit events and status history where implemented.

## 4. AI and decision-support approach

NagrikLens combines deterministic, explainable signals with AI-assisted features. Depending on the workflow, signals can include issue severity, recency, geographic proximity, spatial concentration, neighbourhood reporting coverage, and available independent evidence. The repository includes intelligence utilities for similarity, distance, clustering, candidate ranking, and evaluation.

AI and automated outputs are intended to assist human review. They must not independently establish that an issue is genuine, determine responsibility, or trigger consequential municipal action without authorised human verification.

Known evaluation limitations:

- Text category suggestions use a small synthetic training set and are not calibrated production classifiers.
- Duplicate detection is a review aid; it does not automatically establish that two reports describe the same incident.
- Synthetic/demo observations are excluded from operational candidate ranking and public operational map layers where the application marks them as simulated.
- Prototype evaluation uses configured ground-truth records and a shared top-five inspection budget for comparison. It is not a field-validated study or a measured municipal outcome.

## 5. Technology stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript |
| Maps | Leaflet and OpenStreetMap map tiles |
| Backend | Hatchable serverless JavaScript API routes |
| Database | Hatchable-managed PostgreSQL, parameterised SQL |
| File/evidence storage | Hatchable storage service |
| Authentication | Hatchable email authentication; passkeys where supported by the platform |
| AI | Hatchable AI integration using a securely configured OpenAI provider key for photo analysis |
| Scheduled processing | Hatchable cron for the SLA scheduler |
| Source control | Git and GitHub (`main` branch) |

## 6. System architecture

```text
Resident / Municipal Staff
          |
          v
Static web application (public/)
HTML + CSS + vanilla JavaScript + Leaflet
          |
          v
Hatchable serverless API (api/)
Authentication | role checks | validation | workflow rules
          |
          +-------------------+-------------------+
          |                   |                   |
          v                   v                   v
PostgreSQL database     Evidence storage      AI provider
(migrations/)           (photos/files)        (configured key)
          |
          v
Shared application logic (lib/)
Civic helpers | SLA | intelligence
```

The browser communicates with project API routes. The backend uses the Hatchable SDK and database services. Durable records are stored in PostgreSQL and uploaded evidence is stored using the platform storage service. Staff routes perform role and scope checks; resident-facing responses should expose only the public or owner-scoped information required by the interface.

## 7. Repository structure

```text
api/                 Serverless API endpoints
  civic/             Civic reporting, staff, work-order, mission, SLA and admin APIs
lib/                 Shared civic, SLA and intelligence logic
migrations/          Ordered PostgreSQL schema migrations (0001–0022)
public/              Web pages, CSS, JavaScript, maps and static assets
  index.html         Entry redirect to the civic platform
  login.html         Sign-in interface
  platform.html      Main citizen/staff application shell
  platform.js        Frontend application logic
  platform.css       Application styling
  pune-wards.geojson Ward geographic reference data
  pune-ward-directory.csv Ward reference directory
hatchable.toml       Authentication, AI and scheduled-job configuration
seed.sql             Demonstration/reference seed data
README.md            Project and setup documentation
```

## 8. Setup and deployment

### Important: runtime requirements

This repository is built for the **Hatchable runtime**. It is not a conventional Node.js application and does not currently provide a local `npm run dev` build workflow. The frontend is served as static source files, while backend API routes, authentication, PostgreSQL, storage, AI access, and scheduled jobs depend on Hatchable-managed services. GitHub Pages alone cannot run the complete application.

### Prerequisites

- A Hatchable account with permission to create or access a project.
- A GitHub account to clone, inspect, or contribute to this repository.
- An OpenAI API key if photo-based AI analysis is to be enabled.
- Access to the Hatchable project console to configure services and deploy.

### Deploy an existing project

1. Open the live application or the Hatchable project console: https://hatchable.com/console/projects/nagriklens-ai
2. Open the project source and confirm that the repository files are present.
3. Review `hatchable.toml`. It declares email authentication, the required OpenAI AI provider configuration, database row-access policies, and the hourly SLA scheduler.
4. Configure the required AI provider credential in Hatchable's secure Setup area. Do not put API keys in source files or commit them to GitHub.
5. Confirm that the ordered SQL migrations in `migrations/` have been applied to the project's database. Apply them through the supported Hatchable migration workflow; do not execute them against an unrelated database.
6. Deploy the project through Hatchable and review deployment output for errors or warnings.
7. Test the public resident experience and separately test staff features using accounts that have been assigned the appropriate staff roles.

### Work from a source checkout

```bash
git clone https://github.com/shaswatrajgupta17-del/NagrikLens-AI.git
cd NagrikLens-AI
git checkout main
```

Use the Hatchable project workflow to import or connect this source to a Hatchable project. There is no supported standalone local backend command in this repository snapshot. Do not expose database credentials or provider keys in a `.env` file committed to source control.

### Configuration notes

- `hatchable.toml` is the platform configuration entry point.
- Email authentication is enabled by the project configuration.
- AI photo analysis requires a valid provider key configured securely in Hatchable Setup.
- The SLA scheduler is declared to run hourly. Confirm scheduler status in the Hatchable project console.
- Database schema changes are versioned in `migrations/`. Review migration order and platform execution status before deploying a new environment.
- `seed.sql` contains seed/demo data; inspect it before using it in any environment with real resident information.

## 9. Demonstration and evaluation guidance

For a clear evaluation walkthrough, demonstrate the application in two roles:

1. **Resident journey:** sign in, submit a sample civic issue with a location and evidence, explore the issue listing/map, open My Complaints, and show the resident-visible status timeline and notifications.
2. **Staff journey:** sign in with an authorised staff account, open the 311 request inbox, review/route a request, create or update a linked work order, record progress/evidence, and demonstrate the review/verification controls available to that role.
3. **Community journey:** accept a WardQuest mission, submit field evidence, and show the authorised review and correction workflow.
4. **Intelligence journey:** show the explainable prioritisation/analytics views and explain which data is operational versus synthetic/demo.

Use test accounts and clearly labelled sample data during evaluation. Do not represent a seeded or synthetic record as a real PMC complaint or completed municipal intervention. Do not claim live external integrations unless they have been separately configured and end-to-end verified.

## 10. Security, privacy and responsible use

- Never commit API keys, access tokens, database credentials, private keys, or real resident evidence.
- Keep AI provider credentials in Hatchable's secure configuration.
- Use authorised test accounts for municipal staff functions; staff access is role- and scope-dependent.
- Do not expose internal staff notes, private work-order evidence, personal contact details, or other residents' private records in public interfaces.
- Treat AI output, duplicate matches, severity, and geographic hotspots as decision-support signals that require human review.
- Use synthetic/demo data for public demonstrations unless explicit permission and appropriate safeguards exist for real personal data.
- Before production use, conduct a full security, privacy, accessibility, data-retention, and operational review appropriate to the deploying organisation.

## 11. Current limitations and integration status

- The project is a prototype and is not an official government service.
- Reports are stored in the NagrikLens platform and are not automatically submitted to PMC.
- Labels for Sahaaya, WhatsApp, and Helpline channels do not by themselves mean those external channels are connected.
- Email, WhatsApp, helpline, PMC API, and geocoding integrations must not be considered live unless credentials, configuration, and end-to-end verification have been completed.
- Pune ward/neighbourhood assets provide geographic reference context; they do not establish official live municipal connectivity.
- Public analytics describe records visible in the NagrikLens dataset, not all civic incidents or official municipal performance.
- Synthetic evaluation results are not field-validated municipal impact measurements.

## 12. Roadmap

- Continue improving resident-visible request progress and resolution history while maintaining separation from private staff records.
- Expand end-to-end testing of populated work-order, evidence, and review workflows.
- Improve automated regression checks for role boundaries, row access, and public/private data separation.
- Validate AI suggestions and prioritisation against appropriately governed, representative field data before any operational reliance.
- Add external integrations only after formal configuration, permissions, and end-to-end verification.

## 13. Contributing

Contributions should preserve the Hatchable runtime constraints and existing security boundaries. Before proposing a change:

1. Read the relevant route, shared library, migration, and frontend code.
2. Use parameterised SQL and validate all user-supplied input on the server.
3. Preserve authentication, role checks, and ward/department scope checks.
4. Add an ordered migration for database changes and consider existing data.
5. Test both authorised and unauthorised access paths.
6. Run the Hatchable deployment validation and verify the deployed behaviour.
7. Never include secrets or real personal data in commits, screenshots, fixtures, or issue reports.

## 14. License

No open-source license has been granted in this repository at present. Unless a license is added, all rights are reserved; do not assume permission to reuse, redistribute, or commercially exploit the code.

---

**Project:** NagrikLens AI  
**Release documented:** v45  
**Live application:** https://nagriklens-ai.hatchable.site  
**Repository:** https://github.com/shaswatrajgupta17-del/NagrikLens-AI 