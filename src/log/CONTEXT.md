# src/log/: the night's memory

Appends one fsynced, hash-chained JSON line per event to `night.jsonl`; `src/log/line.ts` holds the
line itself (`DID`, `LogLine`, `hashLine`, `lineText`, `ZERO_HASH`, `isLogLine`) and process identity
lives once in `src/process.ts`.

Interface: `openLog(file)` gives `say(who, did, sentence, {job, ref, ms})`, `read()`, `close()`;
`verifyChain(text)` reports every break, including each line's exact text, so an added field, other
spacing or a wrong-typed field shows as "edited". A power cut leaves a cut last line: `openLog`
removes the whole line, keeps the text in `<file>.torn`, and writes `night.resumed`. One writer holds
`<file>.lock` (pid and start ticks, written to a temp file and linked into place); a live lock is
refused with its pid, a stale or half-written one is taken over by two real processes racing.

Checked by tests/log.test.ts and tests/process.test.ts: append and read back, one problem per kind of
tampering, torn and resume, refusing an edited log, sentence rules, lock races, a SIGKILLed child.
Honest limit: recomputing the whole chain, or cutting lines from the end, needs the last hash
committed to git during the night.
