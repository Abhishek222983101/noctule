# src/log/: the night's memory

Appends one hash-chained JSON line per event to `night.jsonl`, fsynced before `say` returns.

Interface: `openLog(file)` gives `say(who, did, sentence, {job, ref, ms})`, `read()`, `close()`;
`verifyChain(text)` reports every break; the CLI command is `noctule verify <file>`.

`hash` is SHA-256 of the line without `hash`, keys in the fixed order; `prev` chains to the line
before, and the first `prev` is 64 zeros. A power cut leaves the last line cut off: `openLog` removes
it, keeps the removed text in `<file>.torn`, and writes `night.resumed`. One writer holds
`<file>.lock` (pid and start time); a live lock is refused with its pid, a stale one is taken over.

Checked by tests/log.test.ts: append and read back, one problem per kind of tampering, torn and
resume, refusing an edited log, sentence rules, locks, a SIGKILLed child, and `noctule verify` codes.

Honest limit: recomputing the whole chain, or cutting lines from the end, is not caught by the chain
alone — so the last hash is also committed to git during the night.
