# Noctule in plain words
> For people, not agents. Ten minutes. No jargon.

## The story
Close your eyes and try to set a budget. You press Tab. "View notes, button." Tab. "Button." Tab. "380.25, button." You go all the way round the page and the box you need never comes. You can hear the number. Nobody tells you it can be changed, and you can't get to it.

Someone who can see clicks it once and is done.

That is a **dead end**. Web apps are full of them. Teams don't leave them there out of malice. Finding one means sitting with a screen reader for hours, so nobody does.

**Noctule sits there all night.** A noctule is a bat: it finds its way in the dark by listening.

## Who is on the night shift
| Who | Think of | Special rule |
|---|---|---|
| **Scout** | The one with the map | Suggests where to look, touches nothing |
| **Eye** | Someone with a mouse and a camera | Shows a job is possible, sees if anything moved |
| **Ear** | Someone with a keyboard and headphones | Can't see the screen or the code |
| **Hands** | The repair person: Tirion | Can change code. Can't say "done" until it works |
| **Referee** | A checklist, not a person | No opinions |
| **Gate** | The inspector: SonarQube | Nobody on the crew can bribe it |
| **Night Desk** | The one who writes the morning note | Can't approve anything |

Each one lacks something on purpose. Someone who can see the screen would never notice what is missing for someone who can't.

## What a night looks like
| Watch | What you would see |
|---|---|
| **Listening** | The crew tries every job on your app as it is, and writes down what it heard |
| **Fixing** | One dead end at a time. Fix, seven checks, SonarQube, merge into our copy |
| **Cleaning** | SonarQube's own findings, only in files we can now test by ear |
| **Dawn** | Everything is replayed once more, and the report is written |

If the power goes out at 3 am, start it again. It carries on where it was, and nothing is done twice.

## What you get in the morning
One page. What needs you, first. Then what opened up, what was refused and why, and how to check any of it. You can also listen to it: about a minute.

## Why SonarQube and an Ear?
They notice different things. SonarQube can tell that a fix is a messy copy of other code. It can't tell that nobody can finish the job. The Ear is the other way round. In our first trial SonarQube refused a fix that worked, and it was right: the same lines had been written twice.

## What it is not
- Not a promise that your app is accessible. A person with a disability should still test it.
- Not a robot that changes your project on its own. It works in a copy. You decide what comes over.

## Words
[CANON.md](../_shared/CANON.md) has them all, one line each.
