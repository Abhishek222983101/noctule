import byHand from "../../data/by-hand.json";
import { byOutcome, clock, count, type PageReport, phrases, plural, reachable } from "./data.ts";

type Panel = { id: string; picture: string; crop?: string; caption: string; says: string; answer?: string };
type Hand = { at: string; says: string };
/** Only for the real night: the trial has its own times, and nobody touched it. */
export const handsOn = (report: PageReport): Hand[] =>
  report.trial === true ? [] : ((byHand as unknown as Record<string, Hand[]>)[report.night] ?? []);

/** The night as a comic. Each picture says what the report holds, and a picture with nothing to say is not drawn. */
function panelsOf(report: PageReport): Panel[] {
  const { jobs, times } = report;
  const unclear = new Set(byOutcome(report, "unclear").map((job) => job.job));
  const stuck = report.whoSaw.ear.filter((id) => !unclear.has(id));
  const heard = jobs.find((job) => stuck.includes(job.job) && phrases(job.heard.before.value).length > 0);
  const last = phrases(heard?.heard.before.value ?? null).at(-1);
  const tried = jobs.filter((job) => (job.tries.value ?? 0) > 0);
  const back = jobs.flatMap((job) => job.sendBacks);
  const late = back.filter((one) => /time limit/i.test(one.reason.value ?? "")).length;
  const refused = byOutcome(report, "refused").length;
  const merged = jobs.filter((job) => job.pullRequest?.merged.value === true).length;
  const you = byOutcome(report, "needs_a_person").length;
  const lit = jobs.filter(reachable).length;
  const cut = (times.cutOff.value ?? 0) > 0;
  const hands = handsOn(report);
  const panels: (Panel | null)[] = [
    { id: "start", picture: "crew-night-desk", caption: `${clock(times.start.value)}. ${jobs.length} jobs on the list.`, says: "Hide the mouse. We start." },
    stuck.length === 0
      ? null
      : {
          id: "stuck",
          picture: "crew-ear",
          caption: `${count(stuck.length)} ${plural(stuck.length, "time", "times")} the Ear got stuck.`,
          says: last === undefined ? "I pressed every key. It never came." : `“${last}.” And then?`,
        },
    tried.length === 0
      ? null
      : {
          id: "repair",
          picture: "crew-hands",
          caption: `Tirion worked on ${tried.length} ${plural(tried.length, "repair", "repairs")}. ${back.length === 0 ? "None came back." : `${back.length} ${plural(back.length, "try", "tries")} came back.`}`,
          says: late > 0 ? "Fifteen more minutes?" : "Done!",
          answer: back.length > 0 ? "No." : undefined,
        },
    cut
      ? {
          id: "cut",
          picture: "fuse-off",
          crop: "82% 60%",
          caption: hands[0] === undefined ? "Then the power went." : `${hands[0].at}. ${hands[0].says}`,
          says: hands.length > 0 ? "Who made a film in here?" : "I know where we were.",
        }
      : null,
    refused + merged === 0
      ? null
      : {
          id: "gate",
          picture: "crew-gate",
          caption: [merged > 0 && `${merged} merged.`, refused > 0 && `${refused} refused.`].filter(Boolean).join(" "),
          says: refused > 0 ? "It works? Not enough." : "This exact commit? Pass.",
        },
    {
      id: "morning",
      picture: "day",
      crop: "50% 40%",
      caption: `${clock(times.end.value)}. ${lit} of ${jobs.length} windows are lit.`,
      says: you > 0 ? `${count(you)} ${plural(you, "question", "questions")} for you. Coffee first.` : "Nothing needs you. Coffee?",
    },
  ];
  return panels.filter((panel): panel is Panel => panel !== null);
}

export function Comic({ report }: { report: PageReport }) {
  const panels = panelsOf(report);
  return (
    <section className="comic" aria-labelledby="comic-h">
      <h2 id="comic-h">The night in {count(panels.length).toLowerCase()} pictures</h2>
      <ol data-count={panels.length}>
        {panels.map((panel) => (
          <li key={panel.id} data-panel={panel.id}>
            <img src={`/film/wide/${panel.picture}.webp`} alt="" width="1920" height="1080" style={{ objectPosition: panel.crop }} />
            <p className="caption">{panel.caption}</p>
            <p className="bubble">{panel.says}</p>
            {panel.answer !== undefined && <p className="bubble bubble-back">{panel.answer}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
