/** Grey shapes that stand in for the charts while a report loads. */
export function ReportSkeleton() {
  return (
    <div className="skeleton" role="status" aria-busy="true" aria-label="Loading the report">
      <div className="report-charts">
        <div className="panel">
          <span className="sk sk-title" />
          <span className="sk sk-chart" />
        </div>
        <div className="panel">
          <span className="sk sk-title" />
          <span className="sk sk-chart" />
        </div>
      </div>
      <div className="panel">
        <span className="sk sk-row" />
        <span className="sk sk-row" />
        <span className="sk sk-row" />
      </div>
    </div>
  );
}
