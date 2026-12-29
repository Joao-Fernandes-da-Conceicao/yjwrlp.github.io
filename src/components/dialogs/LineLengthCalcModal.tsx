import React, { useMemo, useState } from 'react';
import {
  Calculator,
  ChevronDown,
  ChevronRight,
  LocateFixed,
  Search,
  X,
} from 'lucide-react';
import { EntityId } from '../../core/schema/types';
import { computeAllLineDistanceSummaries } from '../../core/topology/analysis';
import { sortLinesNatural } from '../../core/utils/sort';
import { useEditorStore } from '../../store/useEditorStore';

interface LineLengthCalcModalProps {
  open: boolean;
  onClose: () => void;
  onLocatePoint: (gx: number, gy: number) => void;
}

/**
 * Pure auxiliary on-demand calculator modal:
 * Sums all numeric annotations bound to the same line (in meters) and explicitly reports
 * "该结果为 n 个数字的和", without persisting into LineEntity or cluttering canvas/legend.
 */
export const LineLengthCalcModal: React.FC<LineLengthCalcModalProps> = ({
  open,
  onClose,
  onLocatePoint,
}) => {
  const project = useEditorStore((s) => s.project);
  const setSelection = useEditorStore((s) => s.setSelection);
  const [query, setQuery] = useState('');
  const [expandedLineIds, setExpandedLineIds] = useState<Record<EntityId, boolean>>({});

  const lines = useMemo(
    () => sortLinesNatural(Object.values(project.lines)),
    [project.lines],
  );

  const { byLineId, unboundDistanceCount } = useMemo(
    () => computeAllLineDistanceSummaries(project),
    [project],
  );

  const filteredLines = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return lines;
    return lines.filter((ln) =>
      `${ln.name} ${ln.subName ?? ''} #${ln.id}`.toLowerCase().includes(q),
    );
  }, [lines, query]);

  if (!open) return null;

  const toggleExpand = (lineId: EntityId) => {
    setExpandedLineIds((prev) => ({ ...prev, [lineId]: !prev[lineId] }));
  };

  const formatMeters = (m: number) =>
    Number.isInteger(m) ? m.toLocaleString('zh-CN') : m.toLocaleString('zh-CN', { maximumFractionDigits: 3 });

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[82vh] bg-white rounded-xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden text-xs"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Calculator className="w-4 h-4 text-blue-600 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm text-slate-800">
                线路总长度辅助计算
              </div>
              <div className="text-[11px] text-slate-500">
                汇总绑定到各线路的数字（单位：米），仅作辅助计算，不写入线路参数
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        {lines.length > 0 && (
          <div className="px-4 pt-3 pb-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="筛选线路名 / 英文名 / #ID"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 rounded-md border border-slate-200 bg-slate-50 focus:bg-white focus:border-blue-400 focus:outline-none text-xs"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Per-Line Distance Sum List */}
        <div className="flex-1 overflow-y-auto px-4 pb-3 space-y-2">
          {lines.length === 0 ? (
            <div className="py-10 text-center text-slate-400">
              当前尚未注册任何线路，请先在左侧添加线路并放置绑定该线路的站距数字。
            </div>
          ) : filteredLines.length === 0 ? (
            <div className="py-8 text-center text-slate-400">无匹配线路</div>
          ) : (
            filteredLines.map((ln) => {
              const summary = byLineId[ln.id] ?? {
                lineId: ln.id,
                totalMeters: 0,
                count: 0,
                items: [],
                invalidCount: 0,
              };
              const isExpanded = Boolean(expandedLineIds[ln.id]);
              const kmText =
                summary.totalMeters >= 1000
                  ? `${(summary.totalMeters / 1000).toFixed(2)} 公里`
                  : null;

              return (
                <div
                  key={ln.id}
                  className="rounded-lg border border-slate-200 bg-white overflow-hidden"
                >
                  <div className="p-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-sm shrink-0 border border-black/10"
                        style={{ backgroundColor: ln.color }}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">
                          {ln.name}{' '}
                          <span className="text-[10px] font-normal text-slate-400">
                            #{ln.id}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500">
                          该结果为{' '}
                          <span className="font-semibold text-slate-800">
                            {summary.count}
                          </span>{' '}
                          个数字的和
                          {summary.invalidCount > 0 && (
                            <span className="text-amber-600 ml-1">
                              （另有 {summary.invalidCount} 个非数字标注已忽略）
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex items-center gap-2">
                      <div>
                        <div className="font-mono font-bold text-sm text-slate-900">
                          {formatMeters(summary.totalMeters)}{' '}
                          <span className="text-xs font-normal text-slate-500">
                            米
                          </span>
                        </div>
                        {kmText && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            ≈ {kmText}
                          </div>
                        )}
                      </div>
                      {summary.count > 0 && (
                        <button
                          type="button"
                          onClick={() => toggleExpand(ln.id)}
                          className="p-1 rounded text-slate-400 hover:text-blue-600 hover:bg-slate-100 cursor-pointer"
                          title={isExpanded ? '收起数字明细' : '查看参与相加的数字明细'}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && summary.items.length > 0 && (
                    <div className="px-2.5 pb-2.5 pt-1.5 border-t border-slate-100 bg-slate-50/70">
                      <div className="text-[10px] text-slate-500 mb-1.5">
                        参与计算的 {summary.count} 个数字（点击可定位并选中）：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {summary.items.map((item) => (
                          <button
                            key={item.annotationId}
                            type="button"
                            onClick={() => {
                              setSelection({
                                kind: 'annotation',
                                id: item.annotationId,
                              });
                              onLocatePoint(item.x, item.y);
                              onClose();
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white border border-slate-200 hover:border-blue-400 hover:text-blue-700 font-mono text-[11px] text-slate-700 cursor-pointer transition-colors"
                            title={`坐标 (${item.x}, ${item.y})，点击定位到画布`}
                          >
                            <span>{item.text}</span>
                            <LocateFixed className="w-2.5 h-2.5 text-slate-400" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <div>
            {unboundDistanceCount > 0 ? (
              <span className="text-amber-700">
                另有 {unboundDistanceCount} 个未绑定线路（lineId = 0）的站距数字未计入
              </span>
            ) : (
              <span>所有站距数字均已按绑定的线路实时统计</span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded bg-slate-800 text-white hover:bg-slate-700 font-medium cursor-pointer shrink-0"
          >
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
