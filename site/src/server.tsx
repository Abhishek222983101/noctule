// Used once, while building: writes each page out as plain HTML.
import { renderToStaticMarkup } from "react-dom/server";
import { Report } from "./report/Report.tsx";
import type { PageReport } from "./report/data.ts";

export const morning = (report: PageReport): string => renderToStaticMarkup(<Report report={report} />);
