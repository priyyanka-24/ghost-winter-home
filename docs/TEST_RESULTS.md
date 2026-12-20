# Validation

Run npm test for individual results. Chromium headless tested demo entry, typed bathroom heating, warming after five minutes, cancellation, outage, missed routine, escalation, acknowledgement and resident confirmation. All seven pages measured 390 CSS pixels wide at 390 × 844. No browser errors during this run. Browser speech tests use synthetic inputs. See the README for cloud results.

## Synthetic evaluation

240 independently generated mornings, seed 951, five-minute observations from nominal wake through +110 min. Positive labels mean a missed routine or activity stopping after waking. Labels are only used for scoring. Detection delay starts at nominal wake and includes detected positives only. The fixed timer checks for no movement by 08:00. Personalised uses two missed learned windows. Only GHOST uses context. Outage accuracy includes true negatives, even for comparators that never report outages. CPU time is local mean per decision and excludes I/O.

Method | Precision | Recall | False positive rate | Delay min | Outage accuracy | µs
---|---:|---:|---:|---:|---:|---:
Timer | 20.9% | 56.1% | 66.1% | 38.8 | 90.0% | 0.13
Personalised | 33.9% | 100.0% | 60.7% | 52.1 | 90.0% | 0.37
GHOST | 91.9% | 100.0% | 2.7% | 52.1 | 100.0% | 0.73

These scenarios favour the context rules by supplying accurate mode flags. No clinical or field performance can be inferred.
