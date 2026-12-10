import React, { useMemo, useState } from 'react';
import {
  Cpu,
  Info,
  Layers,
  Lightbulb,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { BoardId, HardwareComponentSpec } from '@shared/types';
import { HARDWARE_BOARDS } from '../data/boards';

interface ComponentInspectorPanelProps {
  boardId: BoardId;
  selectedComponentId: string | null;
  interactive: boolean;
  onSelectComponent: (componentId: string | null) => void;
}

type FilterTab = 'all' | 'core' | 'pins' | 'rear';

export const ComponentInspectorPanel: React.FC<ComponentInspectorPanelProps> = ({
  boardId,
  selectedComponentId,
  interactive,
  onSelectComponent,
}) => {
  const [search, setSearch] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');

  const board = HARDWARE_BOARDS[boardId];
  const selected = useMemo(
    () => board.components.find((c) => c.id === selectedComponentId) || null,
    [board, selectedComponentId],
  );

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return board.components.filter((c) => {
      if (filterTab === 'core' && c.category.endsWith('-pin')) return false;
      if (filterTab === 'pins' && !c.category.endsWith('-pin')) return false;
      if (filterTab === 'rear' && c.side !== 'rear') return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.shortLabel.toLowerCase().includes(q) ||
        c.primaryFunction.toLowerCase().includes(q) ||
        (c.pinNumber && c.pinNumber.toLowerCase().includes(q))
      );
    });
  }, [board.components, filterTab, search]);

  const categoryBadge = (cat: HardwareComponentSpec['category']) => {
    const labels: Record<HardwareComponentSpec['category'], string> = {
      microcontroller: 'Microcontroller / SoC',
      'digital-pin': 'Digital Pin',
      'analog-pin': 'Analog / ADC Pin',
      'power-pin': 'Power / Ground Pin',
      'gpio-pin': 'GPIO Pin',
      connector: 'Port / Connector',
      power: 'Power Regulation',
      interface: 'Hardware Interface',
      led: 'Indicator LED',
      button: 'Pushbutton',
      wireless: 'Wireless / RF',
    };
    return labels[cat] || cat;
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-hidden">
      {/* Selected Component Detail Card */}
      {selected ? (
        <div className="shrink-0 rounded-2xl border border-zinc-300 bg-white p-4 shadow-xs dark:border-neutral-700 dark:bg-[#111111]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                  {categoryBadge(selected.category)}
                </span>
                {selected.pinNumber && (
                  <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700 dark:bg-neutral-800 dark:text-amber-300">
                    {selected.pinNumber}
                  </span>
                )}
                {selected.side === 'rear' && (
                  <span className="rounded-md bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-700 dark:text-purple-300">
                    Rear Side
                  </span>
                )}
              </div>
              <h3 className="mt-1.5 text-sm font-bold leading-snug text-zinc-950 dark:text-white">
                {selected.name}
              </h3>
            </div>
            {interactive && (
              <button
                type="button"
                onClick={() => onSelectComponent(null)}
                title="Close component selection"
                className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <p className="mt-2 text-xs leading-relaxed text-zinc-600 dark:text-neutral-300">
            {selected.description}
          </p>

          <div className="mt-3 space-y-2 border-t border-zinc-200 pt-2.5 text-xs dark:border-neutral-800">
            <div className="flex items-start gap-2">
              <Cpu className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
              <div>
                <span className="font-semibold text-zinc-900 dark:text-neutral-200">Primary Function: </span>
                <span className="text-zinc-600 dark:text-neutral-300">{selected.primaryFunction}</span>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div>
                <span className="font-semibold text-zinc-900 dark:text-neutral-200">Electrical Spec: </span>
                <span className="text-zinc-600 dark:text-neutral-300">{selected.voltageSpec}</span>
              </div>
            </div>
            {selected.examples.length > 0 && (
              <div className="flex items-start gap-2">
                <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <span className="font-semibold text-zinc-900 dark:text-neutral-200">Practical Uses:</span>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-600 dark:text-neutral-300">
                    {selected.examples.map((ex, i) => (
                      <li key={i}>{ex}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="shrink-0 rounded-2xl border border-zinc-200 bg-white p-3.5 dark:border-neutral-800 dark:bg-[#111111]">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-950 dark:text-white">
            <Info className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
            <span>{board.name}</span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-neutral-400">
            {board.summary}
          </p>
          <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-lg bg-zinc-100 px-2.5 py-1.5 dark:bg-neutral-900">
              <div className="text-zinc-500 dark:text-neutral-500">Processor</div>
              <div className="truncate font-medium text-zinc-900 dark:text-neutral-200">{board.mcu}</div>
            </div>
            <div className="rounded-lg bg-zinc-100 px-2.5 py-1.5 dark:bg-neutral-900">
              <div className="text-zinc-500 dark:text-neutral-500">Logic / Power</div>
              <div className="truncate font-medium text-zinc-900 dark:text-neutral-200">
                {board.operatingVoltage}
              </div>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-zinc-500 dark:text-neutral-400">
            {interactive
              ? 'Tip: Tap any pin/IC on the 3D board or select one below.'
              : 'Waiting for Teacher to select a component or switch to Exploration Mode.'}
          </p>
        </div>
      )}

      {/* Component Information Library */}
      <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-zinc-200 bg-white p-3 dark:border-neutral-800 dark:bg-[#111111]">
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-neutral-200">
            <Layers className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>Component & Pin Library</span>
          </div>
          <span className="font-mono text-[10px] text-zinc-500 dark:text-neutral-500">
            {filteredList.length} items
          </span>
        </div>

        <div className="relative mb-2">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400 dark:text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pins (D13, SDA, GPIO2, USB)..."
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 pl-8 pr-3 text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-950 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-600 dark:focus:border-neutral-500"
          />
        </div>

        <div className="mb-2 flex gap-1">
          {(
            [
              ['all', 'All'],
              ['core', 'Board ICs'],
              ['pins', 'Pins'],
              ['rear', 'Rear'],
            ] as Array<[FilterTab, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterTab(key)}
              className={`flex-1 rounded-lg border py-1 text-[11px] font-medium transition ${
                filterTab === key
                  ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-800 dark:border-cyan-400/60 dark:text-cyan-200'
                  : 'border-transparent bg-zinc-100 text-zinc-600 hover:text-zinc-950 dark:bg-neutral-900 dark:text-neutral-400 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
          {filteredList.map((comp) => {
            const isSelected = comp.id === selectedComponentId;
            return (
              <button
                key={comp.id}
                type="button"
                disabled={!interactive}
                onClick={() => onSelectComponent(isSelected ? null : comp.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                  isSelected
                    ? 'border-cyan-500 bg-cyan-500/15 text-cyan-950 dark:border-cyan-400/80 dark:bg-cyan-500/15 dark:text-white'
                    : 'border-zinc-200/80 bg-zinc-50 text-zinc-800 hover:border-zinc-300 hover:bg-zinc-100 dark:border-neutral-800/80 dark:bg-neutral-950 dark:text-neutral-200 dark:hover:border-neutral-700 dark:hover:bg-neutral-900'
                } ${!interactive ? 'cursor-not-allowed opacity-75' : ''}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: comp.badgeColor || '#38bdf8' }}
                    />
                    <span className="truncate text-xs font-semibold">{comp.shortLabel}</span>
                  </div>
                  <div
                    className={`truncate pl-3.5 text-[10px] ${
                      isSelected ? 'text-cyan-800 dark:text-cyan-200/80' : 'text-zinc-500 dark:text-neutral-400'
                    }`}
                  >
                    {comp.primaryFunction}
                  </div>
                </div>
                {isSelected && <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />}
              </button>
            );
          })}
          {filteredList.length === 0 && (
            <div className="py-6 text-center text-xs text-zinc-500 dark:text-neutral-500">
              No components match "{search}".
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
