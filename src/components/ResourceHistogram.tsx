import { useLayoutEffect, type RefObject } from 'react';
import { formatShort } from '../model/dates';
import { formatDays, periodLoad, type ResourceLoad, type Workload } from '../model/workload';
import { useStore } from '../store';
import { periodName, type Timeline } from './timeline';

const HIST_H = 150;
const HIST_PAD = 14; // room above the highest bar

interface Props {
  tl: Timeline;
  w: Workload;
  /** Resource shown; undefined when the project has no resources. */
  selected: ResourceLoad | undefined;
  /** Width of the legend column, to line the chart up with the timeline above. */
  legendWidth: number;
  /** Horizontal scroll container, kept in sync with the timeline above by the parent. */
  chartRef: RefObject<HTMLDivElement | null>;
  initialScrollLeft?: number;
  /** Shows the list of all resources in the legend to pick one (when there is no resource list next to it). */
  resourceList?: boolean;
  /** Day range to highlight, e.g. the selected task. */
  highlight?: [number, number];
}

/** Work of a resource per period against its capacity: work in blue, overload in red, capacity dashed. */
export function ResourceHistogram({ tl, w, selected, legendWidth, chartRef, initialScrollLeft = 0, resourceList, highlight }: Props) {
  const zoom = useStore((s) => s.zoom);
  const selectResource = useStore((s) => s.selectResource);
  const { x, width, header } = tl;
  const periods = header.bottom;

  // Start at the scroll position of the timeline above when shown (on mount only;
  // the parent keeps both in sync afterwards).
  useLayoutEffect(() => {
    if (chartRef.current) chartRef.current.scrollLeft = initialScrollLeft;
  }, []);

  const pls = selected ? periods.map((u) => periodLoad(w, selected, u.start, u.end)) : [];
  const max = Math.max(1, ...pls.map((l) => Math.max(l.load, l.capacity)));
  const hy = (v: number) => HIST_H - (v / max) * (HIST_H - HIST_PAD);
  const capacityPath = periods.map((u, k) => `${k ? 'L' : 'M'}${x(u.start)},${hy(pls[k]?.capacity ?? 0)} H${x(u.end)}`).join(' ');

  return (
    <div className="histogram">
      <div className={`histogram-legend ${resourceList ? 'with-list' : ''}`} style={{ width: legendWidth + 5 }}>
        {resourceList && w.resources.length > 0 ? (
          <ul className="histogram-resources" role="listbox" aria-label="Resource shown in the histogram">
            {w.resources.map((rl) => {
              const over = rl.load.some((v, k) => v > rl.capacity[k] + 1e-6);
              return (
                <li
                  key={rl.resource.id}
                  role="option"
                  aria-selected={rl === selected}
                  className={rl === selected ? 'selected' : ''}
                  onClick={() => selectResource(rl.resource.id)}
                >
                  <span className={over ? 'overloaded' : ''}>{rl.resource.name}</span>
                  <span className="capacity">{rl.resource.capacity}%</span>
                  {over && <span className="badge" title="Overloaded on at least one day">overloaded</span>}
                </li>
              );
            })}
          </ul>
        ) : (
          <b>{selected?.resource.name ?? 'No resources'}</b>
        )}
        {selected && resourceList ? (
          <span>
            Scale {formatDays(max)} d · <i className="swatch work" /> Work <i className="swatch over" /> Overload{' '}
            <i className="swatch capacity" /> Capacity
          </span>
        ) : selected ? (
          <>
            <span>Capacity {selected.resource.capacity}% · scale {formatDays(max)} d</span>
            <span>
              <i className="swatch work" /> Work <i className="swatch over" /> Overload <i className="swatch capacity" /> Capacity
            </span>
          </>
        ) : (
          <span>Add resources to see their workload.</span>
        )}
      </div>
      <div className="histogram-chart" ref={chartRef}>
        <svg width={width} height={HIST_H}>
          {highlight && (
            <rect className="hist-highlight" x={x(highlight[0])} y={0} width={Math.max(2, x(highlight[1]) - x(highlight[0]))} height={HIST_H}>
              <title>{`Selected task: ${formatShort(highlight[0])} → ${formatShort(highlight[1] - 1)}`}</title>
            </rect>
          )}
          {pls.map((pl, k) => {
            const u = periods[k];
            const x1 = x(u.start) + 1;
            const bw = Math.max(1, x(u.end) - x(u.start) - 2);
            const within = Math.min(pl.load, pl.capacity);
            return (
              <g key={u.start}>
                <title>{`${periodName(u, zoom)}: ${formatDays(pl.load)} d / ${formatDays(pl.capacity)} d`}</title>
                <rect className="hist-bg" x={x1} y={0} width={bw} height={HIST_H} />
                {within > 0 && <rect className="hist-work" x={x1} y={hy(within)} width={bw} height={HIST_H - hy(within)} />}
                {pl.load > pl.capacity && (
                  <rect className="hist-over" x={x1} y={hy(pl.load)} width={bw} height={hy(pl.capacity) - hy(pl.load)} />
                )}
              </g>
            );
          })}
          {selected && <path className="hist-capacity" d={capacityPath} />}
        </svg>
      </div>
    </div>
  );
}
