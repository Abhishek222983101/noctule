// AgentRoster, by vamsiy78: https://21st.dev/@vamsiy78/components/agent-roster
// Borrowed from 21st.dev and fitted to the report: the night is over, so a card says what one of the crew did, and
// choosing it lists the jobs.
import { useId, useState } from "react";
import { cn } from "../../lib/utils.ts";

export type CrewMember = { id: string; name: string; tool: string; did: string; jobs: string[]; of: number };

export function AgentRoster({ crew }: { crew: CrewMember[] }) {
  const uid = useId();
  const [selected, setSelected] = useState<string | null>(null);
  const one = crew.find((member) => member.id === selected);
  return (
    <div className="roster">
      <ul>
        {crew.map((member) => {
          const on = member.id === selected;
          return (
            <li key={member.id}>
              <button
                type="button"
                aria-expanded={on}
                aria-controls={`${uid}-jobs`}
                onClick={() => setSelected(on ? null : member.id)}
                className={cn("member", member.jobs.length === 0 && "member-idle")}
              >
                <span className="member-top">
                  <b>{member.name}</b>
                  <span>{member.tool}</span>
                </span>
                <span className="member-did">{member.did}</span>
                <span className="member-share">
                  <span className="meter" aria-hidden="true">
                    <span style={{ width: `${(100 * member.jobs.length) / Math.max(1, member.of)}%` }} />
                  </span>
                  {member.jobs.length} of {member.of} jobs
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <div id={`${uid}-jobs`} className="member-jobs" hidden={one === undefined}>
        {one !== undefined && (
          <>
            <h3>{one.name} worked on</h3>
            {one.jobs.length === 0 ? (
              <p>None of tonight’s jobs.</p>
            ) : (
              <ul>
                {one.jobs.map((job, at) => (
                  <li key={`${at}-${job}`}>{job}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </div>
  );
}
