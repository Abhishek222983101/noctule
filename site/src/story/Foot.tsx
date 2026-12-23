import { SonarGrid } from "../parts/SonarGrid.tsx";
import { WordmarkRevealFooter } from "../parts/WordmarkFooter.tsx";
import { FORK, REPO } from "./facts.ts";

/** The end of the page: the name, with rings of sound going out behind it. */
export const Foot = () => (
  <>
    <SonarGrid className="foot-sound" color="#eeece2" baseOpacity={0.05} dotRadius={1.2} spacing={30} pingEvery={4} ringWidth={60} pingArea={[0.3, 0.7, 0.7, 0.9]} interactive={false} aria-hidden="true" />
  <WordmarkRevealFooter
    wordmark="Noctule"
    brand={{ name: "A noctule is a bat.", blurb: "It finds its way by listening. Built for Night Shift, with Tirion, Omega and SonarQube." }}
    columns={[
      { title: "See it", links: [{ label: "The morning report", href: "/morning/" }, { label: "The small till, to break", href: "https://noctule-till.vercel.app" }] },
      { title: "Check it", links: [{ label: "The code", href: REPO }, { label: "The repaired app", href: FORK }, { label: "Every claim and its proof", href: `${REPO}/blob/main/docs/05-judges/PROOFS.md` }] },
      { title: "Be fair to it", links: [{ label: "What it can’t do", href: `${REPO}/blob/main/docs/05-judges/LIMITS.md` }, { label: "Borrowed parts and credit", href: `${REPO}/blob/main/docs/03-design/COMPONENTS.md` }] },
    ]}
  />
  </>
);
