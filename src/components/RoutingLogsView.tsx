import { useMemo, useState } from 'react';
import { Cloud, Cpu, Trash2, WifiOff } from 'lucide-react';
import type { InferenceLog } from '../types';

interface RoutingLogsViewProps {
  logs: InferenceLog[];
  onClearLocalLogs?: () => void;
  isSignedIn: boolean;
}

type SourceFilter = 'all' | 'on_device' | 'in_cloud';

export function RoutingLogsView({
  logs,
  onClearLocalLogs,
  isSignedIn,
}: RoutingLogsViewProps) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');

  const filteredLogs = useMemo(() => {
    if (sourceFilter === 'all') return logs;
    return logs.filter((log) => log.actualSource === sourceFilter);
  }, [logs, sourceFilter]);

  const stats = useMemo(() => {
    const total = logs.length;
    const onDeviceCount = logs.filter((l) => l.actualSource === 'on_device').length;
    const inCloudCount = total - onDeviceCount;
    const onDevicePct = total > 0 ? Math.round((onDeviceCount / total) * 100) : 0;

    const sortedLatencies = logs.map((l) => l.latencyMs).sort((a, b) => a - b);
    const medianLatency =
      sortedLatencies.length > 0
        ? sortedLatencies[Math.floor(sortedLatencies.length / 2)]
        : 0;

    return { total, onDeviceCount, inCloudCount, onDevicePct, medianLatency };
  }, [logs]);

  return (
    <div className="max-w-[1200px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Hybrid Inference Routing Logs
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Every execution records the requested <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">InferenceMode</code> and the actual <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">response.inferenceSource</code> reported by Firebase AI Logic.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Runs' },
                { id: 'on_device', label: 'On-Device' },
                { id: 'in_cloud', label: 'In-Cloud' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSourceFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  sourceFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {!isSignedIn && logs.length > 0 && onClearLocalLogs && (
            <button
              type="button"
              onClick={onClearLocalLogs}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear Local Logs</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary metrics grid (flat structural cells, tabular numerals) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Total Executions</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.total}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">On-Device Ratio</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.onDevicePct}%
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Local vs. Cloud Split
          </div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.onDeviceCount} / {stats.inCloudCount}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Median Latency</div>
          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {stats.medianLatency} ms
          </div>
        </div>
      </div>

      {/* High-density tabular log view */}
      {filteredLogs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <h2 className="text-base font-semibold text-slate-900">
            No inference runs recorded yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Open any note in the Workspace and run Summarize, Action Items, Rewrite, or Ask to inspect real-time routing provenance here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Timestamp</th>
                  <th className="py-3 px-4">Note</th>
                  <th className="py-3 px-4">Task</th>
                  <th className="py-3 px-4">Requested Mode</th>
                  <th className="py-3 px-4">Actual Source</th>
                  <th className="py-3 px-4">Model</th>
                  <th className="py-3 px-4 text-right">Input Size</th>
                  <th className="py-3 px-4 text-right">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-3 px-4 text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap">
                      {new Date(log.createdAtMs).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900 max-w-[220px] truncate">
                      {log.noteTitle}
                    </td>
                    <td className="py-3 px-4 text-slate-600 capitalize whitespace-nowrap">
                      {log.taskType}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {log.requestedMode}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      {log.actualSource === 'on_device' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                          <Cpu className="w-3.5 h-3.5 shrink-0" />
                          <span>On-Device</span>
                          {log.offline && (
                            <WifiOff className="w-3 h-3 text-slate-500 ml-0.5" />
                          )}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                          <Cloud className="w-3.5 h-3.5 shrink-0" />
                          <span>In-Cloud</span>
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {log.modelName}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {log.charCount.toLocaleString()} chars
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                      {log.latencyMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
