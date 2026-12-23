# src/hands/

Tirion at work: the work order, its home, and one supervised run.

- [order.ts](order.ts) — the work order and the send-back, from a HandsCard, never a JobCard; page text sits fenced under "What the app said".
- [home.ts](home.ts) — writeHome builds a TIRION_HOME: provider profile, literal session header, and the hooks file (<home>/noctule-hooks.json, given to tirion by --hooks-config @<file>); 0700/0600; the key only as an environment name.
- [launch.ts](launch.ts) — the command the supervisor runs: pid file (pid, start ticks, session) on disk before the command spawns; passes exit code or 128+signal on.
- [orphan.ts](orphan.ts) — findOrphan/stopOrphan: only a process under its recorded start ticks, proved ours by the session id in a living member's cmdline when the leader is gone; pid ≤ 1 refused; ESRCH is success.
- [run.ts](run.ts) — runTirion in small parts: prepare (orphan, hook files, hook logs, session record), the launch arguments, supervise (Omega's SubagentSupervisor, only our environment names, --hooks-config @<file>), assemble (the HandsResult). Tirion's own session id kept across turns, the fence's log must have a new line when tools were used, hookStops from <stateDir>/stop.jsonl; key redacted.
- [judge.ts](judge.ts) — pure verdict: supervisor status, the parsed result file and the counts in, result and sentence out, as a table of rules in order (first that speaks decides).
- [../../tests/hands.real.ts](../../tests/hands.real.ts) — one real turn by hand: node tests/hands.real.ts <folder> "<prompt>" with NOCTULE_BASE_URL, NOCTULE_MODEL, NOCTULE_KEY set.

Details: MODULES.md section 9.8; the work order's parts: CREW.md "Hands".
