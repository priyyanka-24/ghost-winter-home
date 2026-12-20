# GHOST

**Guardian for Household Observation, Safety and Trends**
*A home that understands you.*

[Try the live demo](https://ak366zdwsb.execute-api.ap-south-2.amazonaws.com/) · [170-second walkthrough](docs/DEMO_SCRIPT.md) · [Architecture](docs/ARCHITECTURE.md) · [Evaluation](docs/TEST_RESULTS.md) · [Deployment](docs/DEPLOYMENT.md)

![GHOST dashboard with apartment cutaway, bathroom temperature and voice controls](docs/preview.png)

What should a smart home do when nobody has entered the kitchen all morning? GHOST checks whether the sensors are still reporting, compares the morning with a simulated routine and asks the resident directly when something looks unusual. Another person moving through the house cannot dismiss a resident check-in.

Built for AWS Winter Hacks, part of the Bharat Builds Tour.

## Try it in two minutes

1. Choose **Try Demo**. Type “Warm the bedroom to 21 degrees” and then “Two degrees warmer”. Select **+ 5 min** to see the temperature change.
2. Open **Intelligence** to inspect weekday or weekend timing and the signals behind a routine deviation.
3. Under **Experience GHOST**, run **Internet outage**. Monitoring switches to unknown. Run **Missed morning** and advance five minutes to see what happens when devices work but expected activity is missing.
4. Run **Second occupant**. In **Care**, acknowledge the alert, then choose **I’m okay**. These are separate events.
5. In **Settings**, compare simulated electricity use and open **Under the Hood** for the current execution path.

Each scenario resets the current synthetic household. No real heaters, notifications or emergency calls are involved. This prototype cannot verify identity, diagnose a fall or establish anyone’s safety.

## Run locally

Use Node.js 22 or newer. The local server uses only Node’s built-in modules.

~~~sh
node server.mjs
~~~

Open [localhost on port 8791](http://127.0.0.1:8791/). Sessions live in memory until restart. Local mode supports home commands and browser dictation. AWS AI calls require a cloud deployment.

## Build and test

~~~sh
npm ci
npm run verify
npx playwright-core install chromium --only-shell
npm run test:browser
npm run evaluate
~~~

The verification command runs 30 tests and generates a self-contained CloudFormation template at `dist/GHOST.yaml`. Browser tests exercise heating, check-ins, mobile width and simulated microphone input. Evaluation regenerates 240 synthetic mornings and reports detection metrics. Results describe this simulation only.

## Voice and AI status

**Tap to speak** uses browser recognition where available. **Record a clip** requests consent for up to eight seconds of audio. Review the transcript before pressing Send. **Hear replies** enables text-to-speech.

| Capability | Most recent live verification |
| --- | --- |
| API Gateway, Lambda and DynamoDB | Session creation, heating and follow-ups passed |
| Amazon Polly | Returned audio |
| Browser speech input | Tested with synthetic browser events only |
| Bedrock general conversation | Live v3 rejected requests. This branch includes a pending fallback |
| Amazon Transcribe | Live v3 returned unavailable. A revised request needs cloud verification |

The public demo may differ from this branch. See [deployment notes](docs/DEPLOYMENT.md) before updating it. Do not submit real personal or medical information.

## Project map

| Path | Purpose |
| --- | --- |
| `index.html`, `style.css`, `ui.js` | Interactive SVG apartment, assistant and household controls |
| `engine.mjs` | Thermal model, activity baseline, device health and care state |
| `server.mjs` | Local HTTP server, Lambda handler, sessions and AI adapters |
| `template.yaml` | SAM resources, throttles, permissions and expiry |
| `tests/`, `scripts/` | Unit tests and browser checks |
| `docs/` | Walkthrough, diagrams, dataset, evaluation and deployment |

OpenAI Codex assisted with design, implementation, testing and documentation.
