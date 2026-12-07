import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export default function ReportSection({
  title,
  children,
  defaultOpen = false,
  command
}) {
  const [localState, setLocalState] = useState({
    command,
    open: defaultOpen
  });

  const open =
    localState.command === command
      ? localState.open
      : command?.open ?? defaultOpen;

  return (
    <section className="report-accordion">

      <button
        type="button"
        className="report-accordion-header"
        aria-expanded={open}
        onClick={() =>
          setLocalState({
            command,
            open: !open
          })
        }
      >
        <span>{title}</span>

        {open
          ? <ChevronUp size={17} />
          : <ChevronDown size={17} />
        }
      </button>

      {open && (
        <div className="report-accordion-body">
          {children}
        </div>
      )}

    </section>
  );
}
