# Notification Integrations Boundary (Isolated Subsystem)

Third-party notification providers are intentionally isolated inside `backend/src/integrations/notifications/`:

- **Meta Graph API (Messenger)**: Subject to Meta App Review and parent PSID opt-in (`parents.messenger_opt_in_status = 'OPTED_IN'`).
- **Nodemailer (Email fallback)**: Used when Messenger is unavailable or parent opted for email.
- **Semaphore (SMS fallback)**: Used for high-priority absence alerts when Messenger/email fails.

## Strict Architectural Rule

Core academic modules (`attendance`, `scores`, `class-record`, `reminders`) MUST NEVER import or synchronously await Meta Graph API, Nodemailer, or Semaphore SDKs.  
In later phases, core services will only enqueue rows into `notification_outbox` (or emit domain events), allowing this subsystem to retry or fall back independently.

*Note: Phase 0 contains NO provider implementation code.*
