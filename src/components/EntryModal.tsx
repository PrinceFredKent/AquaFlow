import { useEffect, useState, type FormEvent } from 'react';
import { DRINK_TYPES } from '../constants';
import type { DrinkEntry, DrinkTypeId, Unit } from '../types';
import { formatVolume, getDrinkMeta, mlToOz, nowTimeStr, ozToMl } from '../utils';
import { DrinkIcon } from './Icons';

interface EntryModalProps {
  open: boolean;
  editingEntry: DrinkEntry | null;
  defaultDrinkType: DrinkTypeId;
  unit: Unit;
  useHydrationFactor: boolean;
  onClose: () => void;
  onSave: (data: { type: DrinkTypeId; amountMl: number; time: string; note: string }) => void;
  onDelete: (id: string) => void;
}

export function EntryModal({
  open,
  editingEntry,
  defaultDrinkType,
  unit,
  useHydrationFactor,
  onClose,
  onSave,
  onDelete,
}: EntryModalProps) {
  const [drinkType, setDrinkType] = useState<DrinkTypeId>(defaultDrinkType);
  const [amountInput, setAmountInput] = useState<string>('300');
  const [timeInput, setTimeInput] = useState<string>(nowTimeStr());
  const [noteInput, setNoteInput] = useState<string>('');

  useEffect(() => {
    if (!open) return;
    setDrinkType(editingEntry ? editingEntry.type : defaultDrinkType);
    const defaultMl = editingEntry ? editingEntry.amountMl : 300;
    const formattedAmt = unit === 'oz' ? Math.round(mlToOz(defaultMl) * 10) / 10 : defaultMl;
    setAmountInput(String(formattedAmt));
    setTimeInput(editingEntry ? editingEntry.time : nowTimeStr());
    setNoteInput(editingEntry ? editingEntry.note || '' : '');
  }, [open, editingEntry, defaultDrinkType, unit]);

  const chips = unit === 'oz' ? [6, 8, 12, 16, 20, 24] : [150, 250, 350, 500, 750, 1000];
  const parsedAmount = parseFloat(amountInput);
  const hasValidPreview = !Number.isNaN(parsedAmount) && parsedAmount > 0;
  const previewMl = hasValidPreview
    ? unit === 'oz'
      ? ozToMl(parsedAmount)
      : Math.round(parsedAmount)
    : 0;
  const meta = getDrinkMeta(drinkType);
  const effectiveMl = useHydrationFactor ? Math.round(previewMl * meta.factor) : previewMl;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!hasValidPreview) return;
    onSave({
      type: drinkType,
      amountMl: previewMl,
      time: timeInput || nowTimeStr(),
      note: noteInput.trim(),
    });
  }

  return (
    <>
      <div
        id="sheet-backdrop"
        className={`sheet-backdrop ${open ? 'open' : ''}`}
        onClick={onClose}
      />
      <div
        id="sheet-panel"
        className={`sheet-panel ${open ? 'open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
      >
        <div className="sheet-handle w-10 h-1 rounded-full bg-[#d3e2ee] mx-auto mb-4" />
        <div className="flex items-center justify-between mb-4">
          <h3 id="sheet-title" className="text-base font-semibold text-[#0f1f30]">
            {editingEntry ? 'Edit Drink' : 'Add Custom Drink'}
          </h3>
          <button
            id="sheet-close"
            type="button"
            onClick={onClose}
            className="pressable w-8 h-8 rounded-full bg-[#f0f7fc] flex items-center justify-center text-[#587087] cursor-pointer"
            aria-label="Close modal"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form id="entry-form" onSubmit={handleSubmit} className="space-y-4">
          {/* Drink type grid */}
          <div>
            <label className="block text-xs font-semibold text-[#587087] mb-2">Drink Type</label>
            <div id="modal-drink-types" className="grid grid-cols-3 gap-2">
              {DRINK_TYPES.map((dt) => {
                const active = drinkType === dt.id;
                return (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => setDrinkType(dt.id)}
                    className={`pressable flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                      active
                        ? 'bg-[#e0f2fe] border-[#0284c7] text-[#0369a1]'
                        : 'bg-[#f8fbfd] border-[#dfeaf3] text-[#4b6781]'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                      style={{ color: dt.color }}
                    >
                      <DrinkIcon id={dt.id} />
                    </span>
                    <span className="truncate">{dt.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Amount & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="entry-amount"
                id="entry-amount-label"
                className="block text-xs font-semibold text-[#587087] mb-1.5"
              >
                Amount ({unit})
              </label>
              <input
                id="entry-amount"
                type="number"
                step="any"
                min="1"
                max="5000"
                required
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6e7f2] bg-[#f8fbfd] text-sm font-semibold text-[#0f1f30] focus:outline-none focus:border-[#0284c7] focus:bg-white tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="entry-time"
                className="block text-xs font-semibold text-[#587087] mb-1.5"
              >
                Time
              </label>
              <input
                id="entry-time"
                type="time"
                required
                value={timeInput}
                onChange={(e) => setTimeInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6e7f2] bg-[#f8fbfd] text-sm font-semibold text-[#0f1f30] focus:outline-none focus:border-[#0284c7] focus:bg-white tabular-nums"
              />
            </div>
          </div>

          {/* Quick step chips inside modal */}
          <div id="modal-amount-chips" className="flex flex-wrap gap-2">
            {chips.map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmountInput(String(v))}
                className="pressable px-2.5 py-1 rounded-full bg-[#f0f7fc] border border-[#dcebf5] text-xs font-semibold text-[#0369a1] hover:bg-[#e0f2fe] cursor-pointer tabular-nums"
              >
                {v} {unit}
              </button>
            ))}
          </div>

          {/* Note */}
          <div>
            <label
              htmlFor="entry-note"
              className="block text-xs font-semibold text-[#587087] mb-1.5"
            >
              Note (optional)
            </label>
            <input
              id="entry-note"
              type="text"
              maxLength={60}
              placeholder="e.g., After morning run"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#d6e7f2] bg-[#f8fbfd] text-sm text-[#0f1f30] placeholder:text-[#8ea5b9] focus:outline-none focus:border-[#0284c7] focus:bg-white"
            />
          </div>

          {hasValidPreview && (
            <div
              id="modal-effective-preview"
              className="text-xs text-[#0369a1] bg-[#edf7fd] px-3 py-2 rounded-xl flex items-center justify-between"
            >
              <span>Effective hydration</span>
              <strong id="modal-effective-val" className="tabular-nums">
                {formatVolume(effectiveMl, unit)}
                {useHydrationFactor ? ` (${Math.round(meta.factor * 100)}%)` : ''}
              </strong>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            {editingEntry && (
              <button
                id="entry-delete-btn"
                type="button"
                onClick={() => onDelete(editingEntry.id)}
                className="pressable px-4 py-3 rounded-xl border border-[#fecaca] text-sm font-semibold text-[#dc2626] hover:bg-[#fef2f2] cursor-pointer"
              >
                Delete
              </button>
            )}
            <button
              type="submit"
              id="entry-save-btn"
              className="pressable flex-1 py-3 rounded-xl bg-[#0284c7] hover:bg-[#0369a1] text-white text-sm font-semibold shadow-sm cursor-pointer"
            >
              {editingEntry ? 'Save Changes' : 'Add Drink'}
            </button>
          </div>
        </form>
      </div>
    </>
  );
}
