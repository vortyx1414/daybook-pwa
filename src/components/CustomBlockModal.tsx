import { FormEvent, useEffect, useState } from 'react';
import { CalendarPlus, X } from 'lucide-react';
import {
  CATEGORY_META,
  CategoryId,
  RoutineBlock,
  getOffsetFromRoutineStart,
} from '../data/schedule';

interface CustomBlockModalProps {
  open: boolean;
  editingBlock: RoutineBlock | null;
  onClose: () => void;
  onSave: (block: RoutineBlock) => void;
}

const CATEGORY_OPTIONS: CategoryId[] = [
  'neet',
  'boards',
  'server',
  'prayer',
  'tuition',
  'break',
  'sleep',
];

const SECTION_OPTIONS: Array<{ value: 'morning' | 'day' | 'evening'; label: string }> = [
  { value: 'morning', label: 'Morning' },
  { value: 'day', label: 'Day & Tuition' },
  { value: 'evening', label: 'Evening & Sleep' },
];

export function CustomBlockModal({
  open,
  editingBlock,
  onClose,
  onSave,
}: CustomBlockModalProps) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryId>('boards');
  const [section, setSection] = useState<'morning' | 'day' | 'evening'>('day');
  const [start, setStart] = useState('10:00');
  const [end, setEnd] = useState('11:30');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingBlock) {
      setTitle(editingBlock.title);
      setCategory(editingBlock.category);
      setSection(editingBlock.section);
      setStart(editingBlock.start);
      setEnd(editingBlock.end);
      setNote(editingBlock.note || '');
    } else {
      setTitle('');
      setCategory('boards');
      setSection('day');
      setStart('10:00');
      setEnd('11:30');
      setNote('');
    }
  }, [open, editingBlock]);

  if (!open) return null;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const startOffset = getOffsetFromRoutineStart(start);
    let endOffset = getOffsetFromRoutineStart(end);
    if (endOffset <= startOffset) {
      endOffset += 1440;
    }
    const durationMins = endOffset - startOffset;

    const block: RoutineBlock = {
      id: editingBlock?.id || `custom-${Date.now().toString(36)}`,
      section,
      start,
      end,
      startOffset,
      durationMins,
      title: trimmedTitle,
      note: note.trim() || undefined,
      category,
      goals: {
        neetMins: category === 'neet' ? durationMins : undefined,
        boardsMins: category === 'boards' ? durationMins : undefined,
        serverMins: category === 'server' ? durationMins : undefined,
        sleepMins: category === 'sleep' ? durationMins : undefined,
        prayers: editingBlock?.goals.prayers
          ? [...editingBlock.goals.prayers]
          : undefined,
      },
    };
    onSave(block);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-block-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0E0D14]/45 p-4 backdrop-blur-[2px]"
    >
      <div className="card-focus max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-3xl bg-[var(--surface)] p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-[1.5px] border-[#D97706]/55 bg-[#FEF3C7] text-[#92400E]">
              <CalendarPlus className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h3
                id="custom-block-title"
                className="font-display text-lg font-extrabold text-[var(--ink)] leading-tight"
              >
                {editingBlock ? 'Edit Custom Block' : 'Add Custom Block'}
              </h3>
              <p className="mt-0.5 text-xs font-medium text-[var(--ink-muted)]">
                Only affects today’s Custom / Off-Day schedule.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close block editor"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-transparent text-[var(--ink-muted)] cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--paper-soft)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label
              htmlFor="cb-title"
              className="block text-xs font-bold text-[var(--ink)]"
            >
              Block title
            </label>
            <input
              id="cb-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Extra Physics Mock Test"
              className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="cb-category"
                className="block text-xs font-bold text-[var(--ink)]"
              >
                Category
              </label>
              <select
                id="cb-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2.5 text-sm font-semibold text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              >
                {CATEGORY_OPTIONS.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_META[cat].label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="cb-section"
                className="block text-xs font-bold text-[var(--ink)]"
              >
                Part of day
              </label>
              <select
                id="cb-section"
                value={section}
                onChange={(e) =>
                  setSection(e.target.value as 'morning' | 'day' | 'evening')
                }
                className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2.5 text-sm font-semibold text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              >
                {SECTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label
                htmlFor="cb-start"
                className="block text-xs font-bold text-[var(--ink)]"
              >
                Start time
              </label>
              <input
                id="cb-start"
                type="time"
                required
                value={start}
                onChange={(e) => setStart(e.target.value)}
                className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-mono text-sm font-semibold text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="cb-end"
                className="block text-xs font-bold text-[var(--ink)]"
              >
                End time
              </label>
              <input
                id="cb-end"
                type="time"
                required
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-mono text-sm font-semibold text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="cb-note"
              className="block text-xs font-bold text-[var(--ink)]"
            >
              Note{' '}
              <span className="font-medium text-[var(--ink-muted)]">
                (optional)
              </span>
            </label>
            <input
              id="cb-note"
              type="text"
              maxLength={120}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional short detail"
              className="mt-1.5 w-full rounded-xl border-[1.5px] border-[var(--border-strong)] bg-[var(--paper)] px-3.5 py-2.5 text-sm font-medium text-[var(--ink)] focus:border-[var(--ink)] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-tactile min-h-[42px] rounded-xl bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--ink)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-tactile-active min-h-[42px] rounded-xl bg-[#059669] px-4 py-2 text-sm font-semibold text-white cursor-pointer hover:bg-[#047857]"
            >
              {editingBlock ? 'Save Changes' : 'Add Block'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
