import { useMemo, useRef, useState } from 'react';
import { existingGroup, inGroup } from '../model/groups';
import type { Schedule } from '../model/scheduler';
import { computeWorkload, formatDays, periodLoad, sumLoad, type ResourceLoad, type TaskLoad } from '../model/workload';
import { useStore } from '../store';
import { ResourceHistogram } from './ResourceHistogram';
import { SplitPanes } from './SplitPanes';
import { HEADER_H, periodName, ROW_H, TimelineHeader, useTimeline, type Unit } from './timeline';

type Row = { kind: 'resource'; rl: ResourceLoad } | { kind: 'task'; rl: ResourceLoad; tl: TaskLoad };

export function WorkloadView({ sched }: { sched: Schedule }) {
  const project = useStore((s) => s.project);
  const zoom = useStore((s) => s.zoom);
  const selectedId = useStore((s) => s.selectedResourceId);
  const group = useStore((s) => existingGroup(s.project, s.workloadGroup));
  const { selectResource, setView } = useStore.getState();
  const [leftWidth, setLeftWidth] = useState(300);
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const histRef = useRef<HTMLDivElement>(null);

  const tl = useTimeline(sched, project.startDate, zoom);
  const { x, width, header, nonWorking, dw } = tl;
  const periods = header.bottom;
  const w = useMemo(() => {
    const all = computeWorkload(project, sched, tl.from, tl.to);
    return group === null ? all : { ...all, resources: all.resources.filter((rl) => inGroup(rl.resource, group)) };
  }, [project, sched, tl.from, tl.to, group]);
  const taskName = (id: number) => project.tasks.find((t) => t.id === id)?.name ?? '';

  // Load of every resource for every period of the time scale.
  const loads = useMemo(
    () => new Map(w.resources.map((rl) => [rl.resource.id, periods.map((u) => periodLoad(w, rl, u.start, u.end))])),
    [w, periods],
  );

  if (!project.resources.length) {
    return (
      <div className="empty-view">
        <p>No resources yet.</p>
        <p>
          Create them in the <button onClick={() => setView('resources')}>Resources</button> view, or type their names
          in the Resources column of the Gantt view (e.g. <code>Alice;Bob[50%]</code>).
        </p>
      </div>
    );
  }

  const rows: Row[] = w.resources.flatMap((rl) => [
    { kind: 'resource' as const, rl },
    ...(expanded.has(rl.resource.id) ? rl.tasks.map((t) => ({ kind: 'task' as const, rl, tl: t })) : []),
  ]);
  const toggle = (id: number) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selected = w.resources.find((r) => r.resource.id === selectedId) ?? w.resources[0];
  const height = rows.length * ROW_H;
  const cellText = (u: Unit) => x(u.end) - x(u.start) >= 18; // room to print a value

  const left = (
    <div className="table workload-table">
      <div className="thead" style={{ height: HEADER_H }}>
        <div className="th">Resource / task</div>
        <div className="th">Work</div>
      </div>
      {rows.map((row) => {
        const id = row.rl.resource.id;
        if (row.kind === 'task') {
          return (
            <div key={`${id}-${row.tl.taskId}`} className="tr task-row" style={{ height: ROW_H }}>
              <div className="cell" title={taskName(row.tl.taskId)}>{taskName(row.tl.taskId)}</div>
              <div className="cell ro">{formatDays(row.tl.total)} d</div>
            </div>
          );
        }
        const over = loads.get(id)!.some((l) => l.overloaded);
        return (
          <div
            key={id}
            className={`tr resource-row ${id === selected.resource.id ? 'selected' : ''}`}
            style={{ height: ROW_H }}
            onMouseDown={() => selectResource(id)}
          >
            <div className="cell">
              <button className="toggle" onClick={() => toggle(id)} disabled={!row.rl.tasks.length}
                title={expanded.has(id) ? 'Hide tasks' : 'Show tasks'}>
                {expanded.has(id) ? '▾' : '▸'}
              </button>
              <span className={over ? 'overloaded' : ''}>{row.rl.resource.name}</span>
              {over && <span className="badge" title="Overloaded on at least one day">overloaded</span>}
            </div>
            <div className="cell ro">{formatDays(row.rl.total)} d</div>
          </div>
        );
      })}
    </div>
  );

  const right = (
    <div className="gantt-wrap" style={{ width }}>
      <TimelineHeader tl={tl} isOff={zoom === 'day' ? (d) => !sched.baseCal.isBaseWorking(d) : undefined} />
      <svg className="gantt workload-grid" width={width} height={height}>
        {rows.map((row, i) => (
          <rect key={i} className={`row-bg ${i % 2 ? 'alt' : ''} ${row.kind === 'resource' && row.rl === selected ? 'selected' : ''}`}
            x={0} y={i * ROW_H} width={width} height={ROW_H}
            onPointerDown={() => selectResource(row.rl.resource.id)} />
        ))}
        {nonWorking.map((d) => (
          <rect key={d} className="non-working" x={x(d)} y={0} width={dw} height={height} />
        ))}
        {periods.map((u) => (
          <line key={u.start} className="grid" x1={x(u.start)} x2={x(u.start)} y1={0} y2={height} />
        ))}
        {rows.map((row, i) => {
          const y = i * ROW_H;
          if (row.kind === 'task') {
            return (
              <g key={i} className="task-loads">
                {periods.map((u) => {
                  const v = sumLoad(w, row.tl.load, u.start, u.end);
                  return v > 0 && cellText(u) ? (
                    <text key={u.start} x={(x(u.start) + x(u.end)) / 2} y={y + ROW_H / 2 + 4} textAnchor="middle">
                      {formatDays(v)}
                    </text>
                  ) : null;
                })}
              </g>
            );
          }
          const pls = loads.get(row.rl.resource.id)!;
          return (
            <g key={i}>
              {periods.map((u, k) => {
                const pl = pls[k];
                const x1 = x(u.start);
                const cw = x(u.end) - x1;
                // In day zoom, a working day with no capacity is a day off.
                const off = zoom === 'day' && pl.capacity === 0 && sched.baseCal.isBaseWorking(u.start);
                const pct = pl.capacity ? ` (${Math.round((pl.load / pl.capacity) * 100)}%)` : '';
                return (
                  <g key={u.start} onPointerDown={() => selectResource(row.rl.resource.id)}>
                    <title>
                      {`${row.rl.resource.name} — ${periodName(u, zoom)}\n${formatDays(pl.load)} d of work / ${formatDays(pl.capacity)} d available${pct}${off ? '\nDay off' : ''}`}
                    </title>
                    {off && <rect className="absence" x={x1} y={y + 1} width={cw} height={ROW_H - 2} />}
                    {pl.load > 0 && (
                      <rect className={`load-cell ${pl.overloaded ? 'over' : ''}`} x={x1 + 1} y={y + 4} width={cw - 2} height={ROW_H - 8} rx={2} />
                    )}
                    {pl.load > 0 && cellText(u) && (
                      <text className={`load-text ${pl.overloaded ? 'over' : ''}`} x={x1 + cw / 2} y={y + ROW_H / 2 + 4} textAnchor="middle">
                        {formatDays(pl.load)}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
      </svg>
    </div>
  );

  return (
    <div className="workload">
      <SplitPanes
        leftWidth={leftWidth}
        onLeftWidth={setLeftWidth}
        left={left}
        right={right}
        onRightScroll={(sl) => histRef.current && (histRef.current.scrollLeft = sl)}
      />
      <ResourceHistogram tl={tl} w={w} selected={selected} legendWidth={leftWidth} chartRef={histRef} />
    </div>
  );
}
