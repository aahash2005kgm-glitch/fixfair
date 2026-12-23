import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useOrganiserEvent } from "../../hooks/useOrganiserEvent";
import { EmptyState, LoadingState } from "../../components/StateViews";

const PALETTE = ["#2457d6", "#ff6b35", "#15803d", "#c2410c", "#7c3aed", "#dc2626", "#334155"];

export function AnalyticsPage() {
  const { analytics, loading } = useOrganiserEvent();

  if (loading) return <LoadingState message="Computing live analytics..." />;
  if (!analytics) {
    return (
      <EmptyState
        title="No Event Analytics Yet"
        description="Select or create an event with repair requests to view charts."
      />
    );
  }

  const outcomeData = [
    { name: "Completed", value: analytics.totals.successful_repairs, color: "#15803d" },
    { name: "Unrepairable", value: analytics.totals.failed_repairs, color: "#dc2626" },
    { name: "In Progress", value: analytics.totals.in_progress_repairs, color: "#ff6b35" },
    { name: "Pending", value: analytics.totals.pending_repairs, color: "#2457d6" },
  ].filter((d) => d.value > 0);

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1>Event Analytics</h1>
          <p>
            Six live performance views for <strong>{analytics.event.name}</strong>.
          </p>
        </div>
        <div className="row-wrap">
          <span className="badge badge-completed">
            Success Rate: {analytics.totals.success_rate}%
          </span>
          {analytics.totals.avg_repair_minutes !== null && (
            <span className="badge badge-queued">
              Avg Repair: {analytics.totals.avg_repair_minutes} min
            </span>
          )}
        </div>
      </div>

      <div className="charts-grid">
        {/* 1. Repair status distribution */}
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>1. Repair Status Distribution</h2>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            <ResponsiveContainer>
              <BarChart data={analytics.status_distribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" vertical={false} />
                <XAxis dataKey="status" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" fill="#2457d6" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Repairs completed over time */}
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>2. Repairs Completed Over Time</h2>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            {analytics.completed_over_time.length === 0 ? (
              <p className="muted" style={{ paddingTop: 90, textAlign: "center" }}>
                No completed repairs yet.
              </p>
            ) : (
              <ResponsiveContainer>
                <LineChart data={analytics.completed_over_time}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" />
                  <XAxis dataKey="time" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="completed" stroke="#15803d" strokeWidth={3} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 3. Device categories */}
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>3. Device Categories</h2>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            {analytics.device_categories.length === 0 ? (
              <p className="muted" style={{ paddingTop: 90, textAlign: "center" }}>
                No devices registered yet.
              </p>
            ) : (
              <ResponsiveContainer>
                <BarChart data={analytics.device_categories} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="category" type="category" width={120} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="count">
                    {analytics.device_categories.map((entry, idx) => (
                      <Cell key={entry.category} fill={PALETTE[idx % PALETTE.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 4. Technician performance */}
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>4. Technician Performance</h2>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            {analytics.technician_performance.length === 0 ? (
              <p className="muted" style={{ paddingTop: 90, textAlign: "center" }}>
                No technicians assigned yet.
              </p>
            ) : (
              <ResponsiveContainer>
                <BarChart data={analytics.technician_performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" vertical={false} />
                  <XAxis dataKey="technician" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="completed" name="Completed" stackId="a" fill="#15803d" />
                  <Bar dataKey="active" name="Active" stackId="a" fill="#2457d6" />
                  <Bar dataKey="unrepairable" name="Unrepairable" stackId="a" fill="#dc2626" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 5. Repair success rate */}
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>5. Repair Success Rate</h2>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            {outcomeData.length === 0 ? (
              <p className="muted" style={{ paddingTop: 90, textAlign: "center" }}>
                No repair outcomes yet.
              </p>
            ) : (
              <ResponsiveContainer>
                <PieChart>
                  <Pie
                    data={outcomeData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={88}
                    label
                  >
                    {outcomeData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* 6. Spare-parts consumption */}
        <div className="panel panel-strong">
          <div className="panel-header">
            <h2>6. Spare-Parts Consumption</h2>
          </div>
          <div style={{ width: "100%", height: 260 }}>
            {analytics.parts_consumption.length === 0 ? (
              <p className="muted" style={{ paddingTop: 90, textAlign: "center" }}>
                No spare parts consumed yet.
              </p>
            ) : (
              <ResponsiveContainer>
                <BarChart data={analytics.parts_consumption} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" horizontal={false} />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis dataKey="part" type="category" width={150} tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="used" fill="#ff6b35" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
