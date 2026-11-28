import { comparison, plans } from "./plans";

export function ComparisonTable() {
  return (
    <div className="table-wrap">
      <table className="compare">
        <thead>
          <tr>
            <th>Compare plans</th>
            {plans.map((p) => (
              <th key={p.id}>{p.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {comparison.map((row) => (
            <tr key={row.feature}>
              <th scope="row">{row.feature}</th>
              {row.values.map((v, i) => (
                <td key={plans[i]?.id}>
                  {v === true ? (
                    <span className="yes">
                      ✓<span className="visually-hidden"> Included</span>
                    </span>
                  ) : v === false ? (
                    <span className="no">
                      —<span className="visually-hidden"> Not included</span>
                    </span>
                  ) : (
                    v
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
