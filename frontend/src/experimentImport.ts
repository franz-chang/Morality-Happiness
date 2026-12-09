// Imported files are data only. Validate before replacing the displayed experiment.
export function parseExperiment(text: string): unknown {
  const data: unknown = JSON.parse(text.replace(/^\uFEFF/, ""));
  const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
  const finite = (value: unknown) => typeof value === "number" && Number.isFinite(value);
  const metrics = (value: unknown) => object(value) && Object.values(value).every((v) => v === null || typeof v === "string" || typeof v === "boolean" || finite(v));
  const invalid = () => { throw new Error("Invalid experiment JSON"); };
  if (!object(data) || !object(data.parameters) || !Array.isArray(data.results) || !data.results.length || !Array.isArray(data.comparison) || !data.comparison.length) return invalid();
  if (data.parameters.burn_in_ticks === undefined) data.parameters.burn_in_ticks = 0;
  if (!Number.isInteger(data.parameters.ticks) || Number(data.parameters.ticks) < 1 || !finite(data.parameters.burn_in_ticks) || Number(data.parameters.burn_in_ticks) < 0) return invalid();
  if (!Object.values(data.parameters).every((v) => typeof v === "string" || typeof v === "boolean" || finite(v))) return invalid();
  const ids = new Set<string>();
  for (const row of data.results) {
    if (!object(row) || !object(row.scenario) || typeof row.scenario.id !== "string" || !/^S[1-6]$/.test(row.scenario.id) || ids.has(row.scenario.id)) return invalid();
    if (typeof row.scenario.name !== "string" || !["organized", "group", "individual"].includes(String(row.scenario.mode))) return invalid();
    ids.add(row.scenario.id);
    if (!metrics(row.society_metrics) || !object(row.moral_type_metrics) || !Object.values(row.moral_type_metrics).every(metrics)) return invalid();
    if (!Array.isArray(row.time_series) || !row.time_series.every((point) => object(point) && finite(point.tick) && object(point.by_moral_type) && Object.values(point.by_moral_type).every(metrics) && ["avg_wellbeing", "avg_food_allocated", "minimum_survival_rate"].every((key) => finite(point[key])) && ["avg_objective_wellbeing", "avg_peer_perceived_wellbeing"].every((key) => point[key] == null || finite(point[key])))) return invalid();
    // Optional fields in older exports are initialized to empty collections.
    for (const key of ["system_logs", "agent_logs", "group_records", "promotion_events"]) {
      if (row[key] === undefined) row[key] = [];
      if (!Array.isArray(row[key]) || !row[key].every(object)) return invalid();
    }
    for (const key of ["system_logs", "agent_logs"]) {
      if (!(row[key] as Record<string, unknown>[]).every((log) => typeof log.message === "string" && finite(log.tick))) return invalid();
    }
    for (const key of ["group_metrics", "trade_metrics", "food_accounting", "shell_accounting"]) {
      if (row[key] === undefined) row[key] = {};
      if (!metrics(row[key])) return invalid();
    }
    if (row.role_metrics !== undefined && (!object(row.role_metrics) || !Object.values(row.role_metrics).every(metrics))) return invalid();
  }
  const comparisonIds = new Set<string>();
  for (const row of data.comparison) {
    if (!object(row) || typeof row.scenario_id !== "string" || !ids.has(row.scenario_id) || comparisonIds.has(row.scenario_id)) return invalid();
    if (!["avg_wellbeing", "avg_food_allocated", "social_gini_index", "minimum_survival_rate"].every((key) => finite(row[key]))) return invalid();
    comparisonIds.add(row.scenario_id);
  }
  if (comparisonIds.size !== ids.size) return invalid();
  if (!object(data.model_status)) data.model_status = { framework: "imported", provider: "rule", model: "", base_url: "", active: false, using_fallback: false, reason: "Imported experiment" };
  data.scenarios = data.results.map((row) => (row as Record<string, unknown>).scenario);
  return data;
}
