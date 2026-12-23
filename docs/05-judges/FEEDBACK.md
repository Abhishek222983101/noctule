# Notes for the people behind the tools
> From real use, 22 and 23 December 2026. Kind, exact, and only what we saw.

## Tirion 0.6.0
**Loved:** `--session-id` with `--resume-existing`. One command that starts or continues made a crash-safe step trivial. The Stop hook works headless and Tirion really does go back and fix. With `"onFailure": "block"` a hook that crashes, is missing or hangs blocks the tool: we tried all three, and that is the safe way round. When the fence said no, Tirion told us instead of working around it.

**Tripped over**
- A provider that only speaks chat completions fails until `wire_api = "chat"` is set. The error could name that setting.
- A session still open in another process is refused, which is right. A flag to wait for it or take it over would help after a crash.
- With `--prompt-permission-mode fail-on-ask`, one refused request ends the whole turn. We would like "refuse this one, tell the model, go on". Today we teach the task sheet which commands to avoid.
- A `node_modules` that is a link to a folder outside the workspace ends unattended runs, because each read asks. A hard-linked copy works.
- We put `hooks.json` in the `config` folder of `TIRION_HOME`. It was not read, and nothing said so: only `tirion hooks list` showed "no hooks yet". A line that names the places it looks in would have saved us from a night without a fence. We use `--hooks-config` now, which is exactly right for unattended runs.
- On screen the tools are called `shell`, `write_file` and `read_slice`; a hook gets `Bash`, `Write` and `Read`. A table of both names in the hook docs would help.
- Our hook refused `diff_context`, a read-only tool that no list we read had named. A list of all tool names, by version, would help everyone who writes a fence.
- We ran `git push -u` in one worktree while Tirion worked in another. They share one `.git/config`, and it was damaged. Not Tirion's fault, but anybody who runs several sessions side by side will meet it: a line about worktrees in the docs for unattended runs would help.
- The plugin system is a pleasure: a marketplace straight from a GitHub repository, and a review before install that says what will run.
- Under pressure from the duplicate limit, the model reached for a rename. A note in the default instructions, "never change code only to move a metric", might help everyone.

## Omega 1.9.0
**Loved:** the tool journal's refusal to repeat a step with an unknown outcome. The verdict kernel refusing self-graded work.

**Tripped over**
- `SubagentSupervisor` stops the whole process group on a time-out or a cancel, which is just right. If our own process dies by `kill -9`, the child lives on, and the session record has no process id to find it by. We write one ourselves.
- `idempotent: true` on a tool is silently ignored. It has to be inside `annotations`. A warning would save an hour.
- The default checkpoint store is memory. The first `kill -9` teaches you that. The quickstart could say it.
- `ChatCompletionsCompatibleProvider` tries a server error four times in about five seconds, and a 429 once. We lost two long runs to that. `createRetryingModelProvider` alone doesn't change it for a 429, even with a budget; it needs `withRefusedRetry`, which we only found in the type file. One line in the provider's docs would do.
- When the last allowed turn ends without text, `runAgent` throws `OmegaFinalResponseRequiredError`. It names the turn, but not the messages or the tokens used until then, so the cost of that run can't be counted. Both on the error would help.
- A recipe for "run an outside coding agent as a durable step" is missing. Ours is in `src/hands/`.

- `decidePromotion` explains a refusal with the policy's id and codes. That is right for a ledger, but it is not something to send back to an agent. We build that sentence from the failed receipts ourselves; a `summary` made of them would help everybody who closes the loop.

## SonarQube Cloud
**Loved:** it reads our workflow files too, and refused two real supply-chain risks there before anything else was built. The refusal was correct, and specific enough to turn into an instruction.
**Loved most:** the import of outside findings. Ours was a kind of problem no rule can see, and the gate treated it like any other: one finding, one refusal, no change to the gate.
**Wished for:** automatic analysis can't import outside findings, so a big project has to move to CI for that.
