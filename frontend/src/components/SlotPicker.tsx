import type { DayAvailability } from '@clinic/contracts';
import { dateStripParts, formatTime24 } from '@/lib/dates';
import { cn } from '@/lib/utils';

/** One cell per date that doctorAvailability returned. Dates with no free slot are dashed and disabled. */
export function DateStrip({
  days,
  selected,
  onSelect,
}: {
  days: DayAvailability[];
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  return (
    <div role="group" aria-label="Date" className="flex gap-2 overflow-x-auto pb-1">
      {days.map((d) => {
        const p = dateStripParts(d.date);
        const empty = d.freeCount === 0;
        const isSelected = d.date === selected;
        return (
          <button
            key={d.date}
            type="button"
            disabled={empty}
            aria-pressed={isSelected}
            aria-label={`${p.dow} ${p.num} ${p.mon}, ${empty ? 'no free slots' : `${d.freeCount} free`}`}
            onClick={() => onSelect(d.date)}
            className={cn(
              'flex w-14 shrink-0 flex-col items-center rounded-md border py-2 text-center outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40',
              isSelected && 'border-primary bg-accent text-primary',
              !isSelected && !empty && 'hover:bg-muted',
              empty && 'cursor-not-allowed border-dashed text-muted-foreground opacity-70',
            )}
          >
            <span className="text-[11px] font-medium tracking-wide">{p.dow}</span>
            <span className="text-lg font-semibold leading-6 tabular">{p.num}</span>
            <span className="text-[11px] text-muted-foreground">{p.mon}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Free 30-minute slots of one day, split into morning and afternoon. Taken and past slots are left out. */
export function SlotChips({
  day,
  timeZone,
  selected,
  onSelect,
}: {
  day: DayAvailability;
  timeZone: string;
  selected: string | null;
  onSelect: (startTime: string) => void;
}) {
  const free = day.slots.filter((s) => s.status === 'FREE');
  if (free.length === 0) return <p className="text-sm text-muted-foreground">No free times on this day.</p>;
  const groups = [
    { label: 'Morning', slots: free.filter((s) => formatTime24(s.startTime, timeZone) < '12:00') },
    { label: 'Afternoon', slots: free.filter((s) => formatTime24(s.startTime, timeZone) >= '12:00') },
  ].filter((g) => g.slots.length > 0);
  return (
    <div className="grid gap-3">
      {groups.map((g) => (
        <div key={g.label} role="group" aria-label={g.label} className="grid gap-2">
          <span className="text-xs font-medium text-muted-foreground">{g.label}</span>
          <div className="flex flex-wrap gap-2">
            {g.slots.map((s) => {
              const label = formatTime24(s.startTime, timeZone);
              const isSelected = s.startTime === selected;
              return (
                <button
                  key={s.startTime}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelect(s.startTime)}
                  className={cn(
                    'h-8 w-16 rounded-md border text-sm font-medium tabular outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/40',
                    isSelected ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted',
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
