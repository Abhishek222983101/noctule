import { SonarGrid } from "../parts/SonarGrid.tsx";
import { WordmarkRevealFooter } from "../parts/WordmarkFooter.tsx";
import { FORK, REPO } from "./facts.ts";

/** A row of roofs. Seven windows are lit: the crew is on shift again. */
const Roofs = () => {
  let seed = 11;
  const next = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const row = (from: number, low: number, high: number): { x: number; w: number; h: number }[] => {
    const houses: { x: number; w: number; h: number }[] = [];
    for (let x = from; x < 1600; ) {
      const w = 52 + Math.round(next() * 78);
      houses.push({ x, w, h: low + Math.round(next() * (high - low)) });
      x += w;
    }
    return houses;
  };
  const far = row(-30, 70, 178);
  const near = row(-10, 34, 112);
  const lit = [1, 4, 6, 9, 12, 14, 17];
  return (
    <svg className="foot-roofs" viewBox="0 0 1600 200" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g className="far">
        {far.map((house) => (
          <rect key={house.x} x={house.x} y={200 - house.h} width={house.w + 1} height={house.h} />
        ))}
      </g>
      <g className="near">
        {near.map((house, n) => (
          <g key={house.x}>
            <path d={`M${house.x} 200V${200 - house.h}h${house.w}V200zM${house.x + 10 + (n % 3) * 9} ${200 - house.h}v-13h9v13`} />
            {n % 4 === 2 && <path className="mast" d={`M${house.x + house.w - 14} ${200 - house.h}v-30m-8 7h16m-13 7h10`} />}
          </g>
        ))}
      </g>
      <g className="lights">
        {near.map((house, n) => lit.includes(n) && <rect key={house.x} x={house.x + house.w / 2 - 6} y={200 - house.h + 13} width="11" height="15" />)}
      </g>
    </svg>
  );
};

/** The end of the page: the next night begins. The name stands on the roofs, with rings of sound going out behind it. */
export const Foot = () => (
  <>
    <i className="foot-moon" aria-hidden="true" />
    <SonarGrid className="foot-sound" color="#f3c969" baseOpacity={0.1} dotRadius={1.1} spacing={32} pingEvery={6} ringWidth={80} pingArea={[0.36, 0.1, 0.39, 0.13]} interactive={false} aria-hidden="true" />
    <WordmarkRevealFooter
      wordmark="Noctule"
      reflection={false}
      brand={{ name: "A noctule is a bat.", blurb: "It finds its way by listening. Built for Night Shift, with Tirion, Omega and SonarQube." }}
      columns={[
        { title: "See it", links: [{ label: "Five minutes for judges", href: "/judges/" }, { label: "The morning report", href: "/morning/" }, { label: "The small till, to break", href: "https://noctule-till.vercel.app" }, { label: "The street in live 3D", href: "/?3d" }] },
        { title: "Check it", links: [{ label: "The code", href: REPO }, { label: "The repaired app", href: FORK }, { label: "Every claim and its proof", href: `${REPO}/blob/main/docs/05-judges/PROOFS.md` }] },
        { title: "Be fair to it", links: [{ label: "What it can’t do", href: `${REPO}/blob/main/docs/05-judges/LIMITS.md` }, { label: "Borrowed parts and credit", href: `${REPO}/blob/main/docs/03-design/COMPONENTS.md` }] },
      ]}
    />
    <Roofs />
  </>
);
