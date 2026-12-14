import { useEffect, useMemo, useState } from 'react';
import { Activity, RefreshCw } from 'lucide-react';
import { AdminLayout } from '../../components/admin/AdminLayout';
import {
  fetchAuditLogsAdmin,
  type AuditLogRow,
} from '../../lib/services/adminDataService';

export function AdminActivityPage() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [entityFilter, setEntityFilter] = useState('all');

  const loadLogs = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAuditLogsAdmin(100);
      setLogs(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load audit logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs();
  }, []);

  const entityTypes = useMemo(() => {
    return Array.from(new Set(logs.map((l) => l.entity_type))).sort();
  }, [logs]);

  const filteredLogs = useMemo(() => {
    if (entityFilter === 'all') return logs;
    return logs.filter((l) => l.entity_type === entityFilter);
  }, [logs, entityFilter]);

  return (
    <AdminLayout
      title="Administrative Activity Log"
      subtitle="Authoritative server-generated audit trail recorded by PostgreSQL triggers"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#43554D]">
          <Activity className="h-4 w-4 text-[#39865F]" aria-hidden="true" />
          <span>Showing {filteredLogs.length} immutable audit entries</span>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={entityFilter}
            onChange={(e) => setEntityFilter(e.target.value)}
            aria-label="Filter audit logs by table"
            className="min-h-[38px] rounded-[var(--radius-control)] border border-[#C3D2C8] bg-white px-3 text-xs"
          >
            <option value="all">All Tables</option>
            {entityTypes.map((entity) => (
              <option key={entity} value={entity}>
                {entity}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[var(--radius-control)] border border-[#DCE5DF] bg-white px-3 text-xs font-medium text-[#17231E] hover:border-[#205A3E] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="mb-4 rounded-[var(--radius-control)] border border-[#ED2637]/30 bg-[#FDECEE] p-3 text-xs text-[#ED2637]"
        >
          {error}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-[var(--radius-card)] border border-[#DCE5DF] bg-white shadow-[var(--shadow-card)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#DCE5DF] bg-[#F3F7F4] font-semibold text-[#43554D]">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE5DF]">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#61736B]">
                    Loading audit log...
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#61736B]">
                    No audit entries recorded yet.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#F3F7F4]/50">
                    <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[#61736B]">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#17231E]">{log.action}</td>
                    <td className="px-4 py-3 text-[#205A3E]">{log.entity_type}</td>
                    <td className="px-4 py-3 text-[#43554D]">
                      {log.actor_email ?? log.actor_id ?? 'System'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#61736B] max-w-xs truncate">
                      {JSON.stringify(log.details)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
