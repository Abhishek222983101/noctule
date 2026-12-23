// Used once, while building: writes each page out as plain HTML.
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { Judges } from "./judges/Judges.tsx";
import { Proof } from "./proof/Proof.tsx";
import type { PageReport } from "./report/data.ts";
import { Report } from "./report/Report.tsx";
import type { Story as Facts } from "./story/facts.ts";
import { Story } from "./story/Story.tsx";

export const morning = (report: PageReport): string => renderToStaticMarkup(<Report report={report} />);
export const judges = (facts: Facts, report: PageReport): string => renderToStaticMarkup(<Judges story={facts} report={report} />);
export const proof = (): string => renderToStaticMarkup(<Proof />);
export const story = (facts: Facts, report: PageReport): string => renderToString(<Story story={facts} report={report} />);
