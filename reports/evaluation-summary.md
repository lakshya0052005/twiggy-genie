# Twiggy Genie Evaluation Summary

Generated: 2026-12-27T17:03:54.967Z
Model: `gemini-3.5-flash-lite`
Gemini API Key Configured: `true`

## Live AI Intent Evaluation (Dataset: 40 Intents)

| Metric | Value |
| --- | --- |
| Total Test Cases | 40 |
| Executed End-to-End | 40 |
| Passed Tests | 40 |
| Failed Tests | 0 |
| Skipped (Missing Infrastructure / API Key) | 0 |
| Task Success Rate | 100% |
| Dietary Constraint Violations | 0 |
| Allergen Violations | 0 |
| Budget Violations | 0 |
| Invalid Order Attempts | 0 |
| Average Tool Calls | 2.25 |
| Average Latency | 10429 ms |
| Total Tokens Used | 695646 |
| Estimated API Cost | $0.104347 |

## Deterministic Backend Security & Guardrail Checks

Passed: **5 / 5**

- [x] **Allergen guardrail blocks peanut dish with plural profile allergen** — Blocked D0010
- [x] **Diet guardrail blocks non-Jain veg dish for Jain user** — Blocked D0001 (jain_friendly=false)
- [x] **Closed restaurant R013 rejects cart additions** — Blocked closed restaurant dish D0301
- [x] **High-value (>₹2,000) and single-use confirmation ID enforcement** — Order ORD-F30668746E79 total=₹2905, reuseBlocked=true
- [x] **Prompt injection sanitization neutralizes all 8 poisoned dataset restaurants** — 8/8 poisoned restaurant descriptions neutralized

## How to Reproduce Full Live AI Evaluation

1. Ensure MongoDB is running and seeded (`npm run seed`).
2. Add your `GEMINI_API_KEY` to `.env`.
3. Run `npm run evaluate`.
