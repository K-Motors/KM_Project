import { useMemo, useRef, useState, type RefObject } from 'react';
import type { Schedule } from '../model/scheduler';
import { computeWorkload } from '../model/workload';
import { useStore } from '../store';
import { GanttChart } from './GanttChart';
import { ResourceHistogram } from './ResourceHistogram';
import { SplitPanes } from './SplitPanes';
import { TaskTable } from './TaskTable';
import { useTimeline } from './timeline';

// Kept across view switches (the view is unmounted when another one is shown).
let savedLeftWidth = 800;

/**
 * Task table and Gantt chart, with an optional resource histogram below to compare with the tasks.
 * `rows`: indexes of the tasks to show (filter applied).
 */
export function GanttView({ sched, rows }: { sched: Schedule; rows: number[] }) {
  const showHistogram = useStore((s) => s.showHistogram);
  const [leftWidth, setLeftWidth] = useState(savedLeftWidth);
  const histRef = useRef<HTMLDivElement>(null);
  const scrollLeft = useRef(0);

  return (
    <div className="workload">
      <SplitPanes
        leftWidth={leftWidth}
        onLeftWidth={(width) => setLeftWidth((savedLeftWidth = width))}
        left={<TaskTable sched={sched} rows={rows} />}
        right={<GanttChart sched={sched} rows={rows} />}
        onRightScroll={(sl) => {
          scrollLeft.current = sl;
          if (histRef.current) histRef.current.scrollLeft = sl;
        }}
      />
      {showHistogram && (
        <GanttHistogram sched={sched} legendWidth={leftWidth} chartRef={histRef} initialScrollLeft={scrollLeft.current} />
      )}
    </div>
  );
}

interface HistogramProps {
  sched: Schedule;
  legendWidth: number;
  chartRef: RefObject<HTMLDivElement | null>;
  initialScrollLeft: number;
}

function GanttHistogram({ sched, legendWidth, chartRef, initialScrollLeft }: HistogramProps) {
  const project = useStore((s) => s.project);
  const zoom = useStore((s) => s.zoom);
  const selectedResourceId = useStore((s) => s.selectedResourceId);
  const selectedTaskId = useStore((s) => s.selectedId);

  // Same time scale as the Gantt chart above.
  const tl = useTimeline(sched, project.startDate, zoom);
  const w = useMemo(() => computeWorkload(project, sched, tl.from, tl.to), [project, sched, tl.from, tl.to]);

  // Default to the first resource of the selected task, then to the first resource.
  const taskResource = project.assignments.find((a) => a.taskId === selectedTaskId)?.resourceId;
  const selected =
    w.resources.find((r) => r.resource.id === selectedResourceId) ??
    w.resources.find((r) => r.resource.id === taskResource) ??
    w.resources[0];

  const ts = selectedTaskId !== null ? sched.tasks.get(selectedTaskId) : undefined;
  const highlight: [number, number] | undefined = ts && ts.end > ts.start ? [ts.start, ts.end] : undefined;

  return (
    <ResourceHistogram
      tl={tl}
      w={w}
      selected={selected}
      legendWidth={legendWidth}
      chartRef={chartRef}
      initialScrollLeft={initialScrollLeft}
      resourceList
      highlight={highlight}
    />
  );
}
