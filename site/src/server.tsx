// Used once, while building: writes each page out as plain HTML.
import { renderToStaticMarkup } from "react-dom/server";
import type { PageReport } from "./report/data.ts";
import { Report } from "./report/Report.tsx";
import type { Story as Facts } from "./story/facts.ts";
import { Story } from "./story/Story.tsx";

export const morning = (report: PageReport): string => renderToStaticMarkup(<Report report={report} />);
export const story = (facts: Facts, report: PageReport): string => renderToStaticMarkup(<Story story={facts} report={report} />);
