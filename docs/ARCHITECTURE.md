# Architecture

```mermaid
flowchart LR
  B[Browser and optional speech] -->|Local| N[Node HTTP]
  N --> M[Memory per cookie]
  B -. Staging .-> A[API Gateway HTTP API]
  A --> L[Lambda]
  L --> D[DynamoDB session with revision and TTL]
  N --> E[Shared engine.mjs]
  L --> E
  E --> T[Thermal simulation]
  E --> H[Heartbeat health]
  E --> R[Routine score]
  H --> C[Check-in evaluation]
  R --> C
```

```mermaid
stateDiagram-v2
  Normal --> Waiting: Missed windows or impact
  Waiting --> Notified: Simulated timeout
  Normal --> Notified: Help
  Notified --> Acknowledged: Caregiver action
  Waiting --> Confirmed: Resident response
  Notified --> Confirmed: Resident response
  Acknowledged --> Confirmed: Resident response
```

## HTTP contract
GET / serves the client. POST /demo requires application/json, up to 6000 characters for commands or 345000 for audio requests. Use a fresh UUID per operation. Send {"id":"12345678-1234-4234-8234-123456789abc","args":["join"]} and retain the HttpOnly cookie. Only synthetic sessions are available. Replay protection covers 64 recent mutation IDs and returns current state. Sessions expire after 24 hours. Successful JSON includes rooms, t in simulation minutes, health, phase, log, times, comparison, version and ms. Errors contain error, with 400 for invalid commands, 401 for missing sessions, 403 for unsupported requests and 409 for competing cloud writes. Refresh before retrying a conflict.

Arguments follow [operation, roomIndex, value, optionalDelayMinutes]. Room order is Bedroom, Bathroom, Living room, Kitchen, Entrance, Hallway. Omit unused trailing fields. Use room 0 for global settings.

- poll reads state, tick advances 1–1440 minutes, speed accepts 0/1/10/60/600, scene takes the returned scenes index and profile takes 0–3.
- warm, target and schedule accept integer °C from 18 through 24. Schedule adds 1–1440 minutes until arrival. stop cancels. light and sensor toggle. move creates anonymous motion.
- ask takes command text up to 800 characters. status, why, history and energy return summaries.
- help, ok and ack operate the simulated workflow. limit sets 1–30 minutes. guest, eco and auto accept booleans. away, visit and delay take minutes. out accepts −10 to 30°C. tariff accepts ₹1–50/kWh.

## Models
Each simulated minute uses T next = T + (P × on − k × (T − outside)) / (60 C). P is kW, k is kW/K and C is kWh/K. Forward simulation stops at target or 90 minutes. The scheduled controller recomputes the required lead each minute. Eco skips automatic starts above a forecast of 0.6 kWh. Energy compares thermostats over identical 1440-minute runs. Fixed arrivals are 07:00, 07:15, 07:55 and 07:40 in room order. Test arrivals offset the learned routine and are shared by all strategies.

Seeded profile histories contain 30 days of variable events. Morning window ends use weekday or weekend maxima. Two of three missed signals trigger a check-in unless context suppresses it. An offline device or heartbeat older than two minutes makes the score unknown. An explicit help request bypasses routine scoring. A simulated stationary first track with continued second-track motion has a separate check-in rule. The percentage is a missing-signal fraction.
