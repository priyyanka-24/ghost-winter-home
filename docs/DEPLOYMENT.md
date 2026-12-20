# Deploying GHOST

The current public staging stack is **ghost-winter-staging** in Hyderabad (`ap-south-2`). Keeping the same stack preserves its endpoint and session table. GitHub stores the source. The backend requires AWS or the local Node process.

## Before an update

- Verify the AWS account, region and no-charge Free Plan in Billing. Do not upgrade or enable paid model subscriptions. The project has no hard rupee billing cap.
- Keep the prior known-good template for rollback. Review any change in data handling or IAM permissions.
- Run `npm ci`, `npm run verify` and the browser checks from the README. Generated templates and dependencies are excluded from Git.

## Update in CloudFormation

1. Open the [Hyderabad console](https://ap-south-2.console.aws.amazon.com/cloudformation/home?region=ap-south-2). Select the existing staging stack.
2. Choose **Update stack → Make a direct update → Replace existing template → Upload a template file**. Choose `dist/GHOST.yaml` and retain the stack name.
3. Review the SAM transform, Lambda role and change preview. Stop if the table or API would be replaced or removed. Keep rollback enabled.
4. Submit and wait for **UPDATE_COMPLETE**. Open **Outputs → DemoUrl** in a fresh browser session.
5. Verify the walkthrough, a free-form question and a consented test clip. Confirm provider labels and actual results. If a regression occurs, update the same stack with the prior template.

## Operational limits

The public demo has synthetic sessions identified by an HttpOnly cookie. DynamoDB enforces conditional revisions and session expiry after 24 hours. Physical deletion by TTL is asynchronous. Each session can simulate both care roles. This is unsuitable for private resident records.

The table also holds shared counters for 60 Nova attempts, 55 Polly attempts and 12 Transcribe attempts. Resetting a scenario does not replenish them. They constrain AI attempts only. Traffic, logs, storage and retries can still consume AWS credits. Keep the simulation paused when idle.

Home state uses Hyderabad. The AI adapters call US endpoints. General chat may include the current question and excerpts of four prior turns. A validation failure can use the US Nova Micro profile. The primary recognizer is provided by the browser. The optional clip route sends PCM audio to Transcribe. The application does not persist the raw recording. Submitted text can remain in the session. Polly reads the first 240 characters when enabled.

The demo does not use real sensors, real caregiver delivery, always-on monitoring or production role-based authentication. Never commit secrets, recordings or session cookies.
