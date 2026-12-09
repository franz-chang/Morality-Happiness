import {
  Activity,
  CircleStop,
  ChevronLeft,
  ChevronRight,
  Download,
  Upload,
  ArrowLeft,
  Languages,
  Network,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  TerminalSquare,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { HuntingAnimation } from "./HuntingAnimation";
import { parseExperiment } from "./experimentImport";
import { createHtmlReport } from "./htmlReport";

type Parameters = Record<string, number | string | boolean>;

type Scenario = {
  id: string;
  name: string;
  mode: string;
  mode_label: string;
  resource_label: string;
  base_resource: number;
  target_supply_ratio: number;
};

type MetricMap = Record<string, number | string | boolean | null>;

type MoralMetric = MetricMap & { label: string };

type TimePoint = {
  tick: number;
  avg_food_allocated: number;
  avg_wellbeing: number;
  avg_objective_wellbeing?: number | null;
  avg_peer_perceived_wellbeing?: number | null;
  social_gini_index: number;
  minimum_survival_rate: number;
  total_food: number;
  by_moral_type: Record<string, MoralMetric>;
};

type ScenarioResult = {
  scenario: Scenario;
  food_accounting?: MetricMap;
  shell_accounting?: MetricMap;
  model_status: ModelStatus;
  society_metrics: MetricMap;
  moral_type_metrics: Record<string, MoralMetric>;
  group_metrics: MetricMap;
  time_series: TimePoint[];
  system_logs: LogEntry[];
  agent_logs: LogEntry[];
  group_records: Array<Record<string, number | string>>;
  trade_metrics?: MetricMap;
  role_metrics?: Record<string, MetricMap>;
  hierarchy?: {
    chief_id?: number;
    chieftain_ids?: number[];
    hunter_assignments?: Record<string, number[]>;
  };
  promotion_events?: Array<Record<string, number | string | boolean>>;
};

type BatchResult = {
  parameters: Parameters;
  scenarios: Scenario[];
  results: ScenarioResult[];
  comparison: Array<Record<string, number | string | boolean | null>>;
  model_status: ModelStatus;
};

type ModelOption = {
  id: string;
  label: string;
  model: string;
  base_url: string;
  description: string;
};

type ModelStatus = {
  framework: string;
  provider: string;
  model: string;
  base_url: string;
  active: boolean;
  using_fallback: boolean;
  reason: string;
};

type LogEntry = {
  tick: number;
  scenario_id: string;
  sequence?: number;
  received_at?: string;
  level?: string;
  event?: string;
  agent_id?: number;
  moral_label?: string;
  action?: string;
  result?: string;
  decision_source?: string;
  decision_reason?: string;
  allocated_food?: number;
  effective_need?: number;
  fatigue_after?: number;
  status_after?: string;
  wellbeing_after?: number;
  message: string;
};

type Language = "zh" | "en";

type StatusKey = "ready" | "apiOffline" | "running" | "complete" | "error" | "reset" | "stopped" | "paused";
type ModelTestStatus = "idle" | "testing" | "ok" | "fail";

type ModelTestState = {
  provider: string;
  status: ModelTestStatus;
  message: string;
  latency_ms?: number;
};

type StreamEvent = {
  type: string;
  tick?: number;
  replication?: number;
  parameters?: Parameters;
  scenarios?: Scenario[];
  model_status?: ModelStatus;
  scenario?: Scenario;
  scenario_id?: string;
  target?: "system_logs" | "agent_logs";
  log?: LogEntry;
  result?: BatchResult | ScenarioResult;
  error?: string;
  logged?: boolean;
  checkpoint?: Checkpoint;
};

type Checkpoint = { available?: boolean; status: string; ids: string[]; parameters: Parameters; replication: number; scenario_index: number; tick: number };

const defaultParams: Parameters = {
  population_size: 24,
  ticks: 10,
  replications: 1,
  seed: 42,
  food_scale: 1.6,
  scarcity_resource_multiplier: 1.21094,
  abundance_resource_multiplier: 0.92285,
  alpha: 1.15,
  alpha_individual: 1.35,
  lambda_c: 0.2,
  lambda_g: 0.25,
  environment_volatility: 0.1,
  organized_equal_weight: 0.8,
  individual_transfer_strength: 0.18,
  relationship_memory_weight: 0.15,
  moral_consistency_weight: 0.2,
  autonomy_weight: 0.1,
  enable_participation_choice: true,
  moral_adaptation_rate: 0.01,
  trade_enabled: true,
  rank_enabled: true,
  rank_split_enabled: true,
  promotion_enabled: true,
  initial_shells: 30,
  initial_shells_distribution: "uniform",
  initial_shells_min: 20,
  initial_shells_max: 40,
  burn_in_ticks: 28,
  relief_source: "external",
  public_food_reserve: 30,
  reference_meals_per_agent: 8,
  shell_base_price: 1,
  shell_min_price: 0.2,
  shell_max_price: 5,
  market_price_rule: "demand_supply",
  buyer_budget_fraction: 0.5,
  trade_safety_buffer: 1.5,
  idio_sigma: 0.3,
  chief_share_weight: 4,
  chieftain_share_weight: 2,
  hunter_share_weight: 1,
  chief_leadership_share: 4 / 130,
  chieftain_slots: 7,
  hunters_per_chieftain: 16,
  promotion_period: 28,
  promotion_shell_weight: 0.8,
  promotion_hunting_weight: 0.2,
  llm_provider: "rule",
  llm_sample_rate: 0,
};

const fallbackScenarios: Scenario[] = [
  { id: "S1", name: "匮乏强组织总体行动", mode: "organized", mode_label: "全体高度有组织行动", resource_label: "高度匮乏", base_resource: 0.35, target_supply_ratio: 0.8 },
  { id: "S2", name: "匮乏弱组织抱团行动", mode: "group", mode_label: "自由抱团行动", resource_label: "高度匮乏", base_resource: 0.35, target_supply_ratio: 0.8 },
  { id: "S3", name: "匮乏弱组织各自行动", mode: "individual", mode_label: "各自行动", resource_label: "高度匮乏", base_resource: 0.35, target_supply_ratio: 0.8 },
  { id: "S4", name: "丰裕强组织总体行动", mode: "organized", mode_label: "全体高度有组织行动", resource_label: "基础丰裕", base_resource: 0.75, target_supply_ratio: 1.025 },
  { id: "S5", name: "丰裕弱组织抱团行动", mode: "group", mode_label: "自由抱团行动", resource_label: "基础丰裕", base_resource: 0.75, target_supply_ratio: 1.025 },
  { id: "S6", name: "丰裕弱组织各自行动", mode: "individual", mode_label: "各自行动", resource_label: "基础丰裕", base_resource: 0.75, target_supply_ratio: 1.025 },
];

const moralOrder = [
  "self_development",
  "self_restraint",
  "altruistic_development",
  "altruistic_restraint",
];

const moralColors: Record<string, string> = {
  self_development: "#2f6f73",
  self_restraint: "#bd8b2f",
  altruistic_development: "#7b5aa6",
  altruistic_restraint: "#c95f4a",
};

const apiBase = import.meta.env.VITE_API_BASE ?? "";

const copy = {
  zh: {
    title: "部落狩猎模拟仿真",
    params: "参数",
    collapseParams: "收起参数面板",
    expandParams: "展开参数面板",
    collapseButton: "收起",
    expandButton: "展开",
	    model: "模型",
	    run: "运行",
	    reset: "重置",
	    stop: "停止",
    downloadJson: "导出实验数据",
    exportButton: "导出",
	    switchLanguage: "切换语言",
	    analysisButton: "实验结果分析",
	    analysisTitle: "实验结果分析",
	    exportResult: "导出结果",
	    back: "返回",
	    ticks: "轮数",
    replications: "重复次数",
    population: "人口",
    foodScale: "食物尺度",
    scarcityMultiplier: "匮乏档资源校准",
    abundanceMultiplier: "丰裕档资源校准",
    lambdaC: "强组织增益",
    lambdaG: "抱团增益",
    envVolatility: "环境波动",
    moralWeight: "道德一致权重",
    autonomyWeight: "自主权重",
    relationMemory: "关系记忆权重",
    moralAdaptation: "道德适应率",
    economy: "交易与身份制度",
    tradeEnabled: "开放自由交易",
    rankEnabled: "启用三级身份",
    rankSplitEnabled: "身份差额分成",
    promotionEnabled: "周期身份评选",
    initialShells: "初始贝壳/人",
    shellPrice: "基础价格（贝壳/餐）",
    reliefSource: "救济来源",
    publicFoodReserve: "公共粮仓初始量",
    tradeSafety: "交易储备倍数",
    chiefWeight: "首领分成权重",
    chieftainWeight: "酋长分成权重",
    hunterWeight: "猎人分成权重",
    chiefLeadershipShare: "首领领导份额",
    chieftainSlots: "酋长名额",
    huntersPerChieftain: "酋长辖下猎人",
    promotionPeriod: "身份评选周期",
    shellPromotionWeight: "贝壳评选权重",
    huntingPromotionWeight: "狩猎评选权重",
    economySummary: "交易与身份结果",
    shellBalance: "平均贝壳",
    shellGini: "贝壳基尼",
    tradeVolume: "成交餐数",
    supplyRatio: "实测/目标供给比",
    externalRelief: "外部救济总量",
    publicRelief: "公共粮仓救济总量",
    foodLedger: "食物账本误差",
    roleConsumed: "平均实际消费",
    unfundedDemand: "无支付能力需求（餐）",
    participationRate: "交易参与率",
    promotions: "身份变动",
    chief: "首领",
    chieftain: "酋长",
    hunter: "猎人",
    populationCount: "人数",
    roleFood: "平均分得肉量",
    roleWellbeing: "平均幸福",
    roleShells: "平均贝壳",
    economyComparison: "财富与交易对比",
    roleComparison: "三级身份分层",
    roleMobility: "身份流动与评选",
    marketPrice: "归一化价格 p/A",
    currentChief: "当前首领",
    quota: "辖额",
    eventTick: "轮次",
    eventAgent: "Agent",
    eventChange: "身份变化",
    eventShells: "贝壳",
    noPromotion: "本次实验暂无身份变动",
    tradeProfile: "交易结构画像",
    shellEquality: "贝壳均衡",
    selfSufficiency: "食物自给",
    tradeRounds: "交易轮次",
    huntingContribution: "狩猎贡献",
    bestWellbeing: "最高幸福",
    bestFood: "最高肉量",
    fairest: "最低不平等",
    minimumSurvival: "最低保障",
    state: "状态",
    waiting: "等待仿真结果",
    systemLog: "系统运行日志",
    notRun: "未运行",
    entries: "条",
    comparison: "六情境对比",
    moralFood: "道德类型收益",
    moralWellbeing: "道德类型幸福",
    wellbeingTrend: "幸福感动态",
    fitHeatmap: "适配热力",
    groupNetwork: "抱团结构",
    wellbeing: "幸福",
    food: "肉量",
    avgWellbeing: "平均幸福",
    survival: "最低保障",
    meat: "肉",
    fatigue: "疲劳",
    logWellbeing: "幸福",
    decision: "驱动",
    testRoute: "检测模型通路",
    modelTestIdle: "未测",
    modelTestTesting: "检测中",
    modelTestOk: "通畅",
    modelTestFail: "失败",
    ready: "Ready",
    apiOffline: "API offline",
    running: "Running",
	    complete: "Complete",
	    error: "Run failed",
	    resetDone: "已清空",
	    stopped: "已停止",
	  },
  en: {
    title: "Micro Hunting Tribe Simulation",
    params: "Parameters",
    collapseParams: "Collapse parameters",
    expandParams: "Expand parameters",
    collapseButton: "Collapse",
    expandButton: "Expand",
	    model: "Model",
	    run: "Run",
	    reset: "Reset",
	    stop: "Stop",
    downloadJson: "Export experiment data",
    exportButton: "Export",
	    switchLanguage: "Switch language",
	    analysisButton: "Analysis",
	    analysisTitle: "Experiment Analysis",
	    exportResult: "Export Image",
	    back: "Back",
	    ticks: "Ticks",
    replications: "Replications",
    population: "Population",
    foodScale: "Food scale",
    scarcityMultiplier: "Scarcity calibration",
    abundanceMultiplier: "Abundance calibration",
    lambdaC: "Organized gain",
    lambdaG: "Group gain",
    envVolatility: "Environment volatility",
    moralWeight: "Moral consistency",
    autonomyWeight: "Autonomy weight",
    relationMemory: "Relationship memory",
    moralAdaptation: "Moral adaptation",
    economy: "Trade & hierarchy",
    tradeEnabled: "Enable free trade",
    rankEnabled: "Enable three-tier roles",
    rankSplitEnabled: "Role-based shares",
    promotionEnabled: "Periodic promotion",
    initialShells: "Initial shells / agent",
    shellPrice: "Base price (shells/meal)",
    reliefSource: "Relief source",
    publicFoodReserve: "Initial public granary",
    tradeSafety: "Trade reserve buffer",
    chiefWeight: "Chief share weight",
    chieftainWeight: "Chieftain share weight",
    hunterWeight: "Hunter share weight",
    chiefLeadershipShare: "Chief leadership share",
    chieftainSlots: "Chieftain slots",
    huntersPerChieftain: "Hunters per chieftain",
    promotionPeriod: "Promotion period",
    shellPromotionWeight: "Shell ranking weight",
    huntingPromotionWeight: "Hunting ranking weight",
    economySummary: "Trade & hierarchy result",
    shellBalance: "Avg shells",
    shellGini: "Shell Gini",
    tradeVolume: "Meals traded",
    supplyRatio: "Realized/target supply",
    externalRelief: "External aid total",
    publicRelief: "Public-granary aid total",
    foodLedger: "Food ledger error",
    roleConsumed: "Avg food consumed",
    unfundedDemand: "Unaffordable demand (meals)",
    participationRate: "Trade participation",
    promotions: "Role changes",
    chief: "Chief",
    chieftain: "Chieftain",
    hunter: "Hunter",
    populationCount: "Population",
    roleFood: "Avg allocated food",
    roleWellbeing: "Avg wellbeing",
    roleShells: "Avg shells",
    economyComparison: "Wealth & trade comparison",
    roleComparison: "Three-tier role breakdown",
    roleMobility: "Role mobility & promotion",
    marketPrice: "Normalized price p/A",
    currentChief: "Current chief",
    quota: "Quota",
    eventTick: "Tick",
    eventAgent: "Agent",
    eventChange: "Role change",
    eventShells: "Shells",
    noPromotion: "No role changes in this experiment",
    tradeProfile: "Trade profile",
    shellEquality: "Shell equality",
    selfSufficiency: "Food self-sufficiency",
    tradeRounds: "Trade rounds",
    huntingContribution: "Hunting contribution",
    bestWellbeing: "Best wellbeing",
    bestFood: "Most food",
    fairest: "Lowest inequality",
    minimumSurvival: "Survival floor",
    state: "Status",
    waiting: "Waiting for result",
    systemLog: "System Run Log",
    notRun: "Not run",
    entries: "entries",
    comparison: "Scenario Comparison",
    moralFood: "Moral-Type Food",
    moralWellbeing: "Moral-Type Wellbeing",
    wellbeingTrend: "Wellbeing Trend",
    fitHeatmap: "Fit Heatmap",
    groupNetwork: "Group Structure",
    wellbeing: "Wellbeing",
    food: "Food",
    avgWellbeing: "Avg wellbeing",
    survival: "Survival floor",
    meat: "Food",
    fatigue: "Fatigue",
    logWellbeing: "Wellbeing",
    decision: "Driver",
    testRoute: "Test model route",
    modelTestIdle: "Untested",
    modelTestTesting: "Testing",
    modelTestOk: "OK",
    modelTestFail: "Failed",
    ready: "Ready",
    apiOffline: "API offline",
    running: "Running",
	    complete: "Complete",
	    error: "Run failed",
	    resetDone: "Reset",
	    stopped: "Stopped",
	  },
} satisfies Record<Language, Record<string, string>>;

const scenarioNameEn: Record<string, string> = {
  S1: "Scarce · Organized",
  S2: "Scarce · Groups",
  S3: "Scarce · Individual",
  S4: "Abundant · Organized",
  S5: "Abundant · Groups",
  S6: "Abundant · Individual",
};

const moralLabelEn: Record<string, string> = {
  self_development: "Self development",
  self_restraint: "Self restraint",
  altruistic_development: "Altruistic development",
  altruistic_restraint: "Altruistic restraint",
  自我发展: "Self development",
  自我克制: "Self restraint",
  发展型利他: "Altruistic development",
  克制型利他: "Altruistic restraint",
};

const resultLabelEn: Record<string, string> = {
  触发极度疲劳救济: "Triggered extreme-fatigue relief",
  狩猎受挫并完成结算: "Hunt failed, settlement completed",
  完成狩猎并完成结算: "Hunt completed, settlement completed",
};

const statusLabelEn: Record<string, string> = {
  Normal: "Normal",
  Extreme_Fatigue: "Extreme fatigue",
};

function numberValue(value: number | string | boolean | null | undefined): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value) || 0;
  if (typeof value === "boolean") return value ? 1 : 0;
  return 0;
}

function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}

const reportElement = document.getElementById("experiment-report");
const savedReport = reportElement ? JSON.parse(reportElement.textContent || "{}") as { result: BatchResult; language: Language; scenario: string } : null;

function App() {
  const [params, setParams] = useState<Parameters>({ ...defaultParams, ...savedReport?.result.parameters });
  const [modelOptions, setModelOptions] = useState<ModelOption[]>([
    { id: "rule", label: "规则默认", model: "deterministic-wellbeing-engine", base_url: "", description: "本地规则评分" },
    { id: "openai", label: "NO.1 API（OpenAI兼容）", model: "gpt-4o", base_url: "https://api.rcouyi.com/v1", description: "Base URL 按官方文档配置；请填写该站控制台的 API Key，模型名可按控制台支持列表调整" },
    { id: "deepseek", label: "DeepSeek-V4.1-Flash-1017", model: "deepseek-v4.1-flash", base_url: "https://api.liangrekui.com/v1", description: "API 调用 ID：deepseek-v4.1-flash；经 Liangrekui OpenAI-compatible 中转的行为驱动" },
    { id: "local-deepseek", label: "本地DeepSeek", model: "deepseek-v4-flash", base_url: "https://uni-api.cstcloud.cn/v1", description: "中国科技云 Uni-API direct-json；优先国内入口并自动备用 Global" },
  ]);
  const [scenarios, setScenarios] = useState<Scenario[]>(savedReport?.result.scenarios ?? fallbackScenarios);
  const [selectedScenarioIds, setSelectedScenarioIds] = useState<string[]>((savedReport?.result.scenarios ?? fallbackScenarios).map((s) => s.id));
  const [activeScenarioId, setActiveScenarioId] = useState(savedReport?.scenario ?? "S1");
  const [result, setResult] = useState<BatchResult | null>(savedReport?.result ?? null);
  const [loading, setLoading] = useState(false);
  const [runProgress, setRunProgress] = useState({ completed: 0, total: 0, scenario: "", tick: 0, replication: 1 });
  const [statusKey, setStatusKey] = useState<StatusKey>(savedReport ? "complete" : "ready");
  const [checkpoint, setCheckpoint] = useState<Checkpoint | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [importError, setImportError] = useState("");
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const importInputRef = useRef<HTMLInputElement>(null);
  const [language, setLanguage] = useState<Language>(() => {
    if (savedReport) return savedReport.language;
    if (typeof window === "undefined") return "zh";
    try { return window.localStorage.getItem("morality_happiness_language") === "en" ? "en" : "zh"; }
    catch { return "zh"; }
  });
  const [view, setView] = useState<"home" | "analysis">(savedReport ? "analysis" : "home");
  const runAbortRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<"stop" | "reset" | null>(null);
  const pausedRef = useRef(false);
  const completedRef = useRef(false);
  const runScopeRef = useRef({ ids: selectedScenarioIds, ticks: 10, replications: 1 });
  const [isControlPanelCollapsed, setIsControlPanelCollapsed] = useState(false);
  const t = copy[language];
  useEffect(() => {
    if (savedReport) return;
    fetch(`${apiBase}/api/checkpoint`).then((response) => response.json()).then((data: Checkpoint) => {
      if (data.available && data.status !== "complete") setCheckpoint(data);
    }).catch(() => undefined);
  }, []);
  const selectedProviderId = String(params.llm_provider ?? "rule");
  const [modelTest, setModelTest] = useState<ModelTestState>({
    provider: selectedProviderId,
    status: "idle",
    message: "",
  });

  useEffect(() => {
    if (savedReport) return;
    Promise.all([
      fetch(`${apiBase}/api/defaults`).then((res) => res.json()),
      fetch(`${apiBase}/api/scenarios`).then((res) => res.json()),
    ])
      .then(([defaults, scenarioPayload]) => {
        setParams({ ...defaultParams, ...defaults.parameters });
        if (defaults.model_options?.length) setModelOptions(defaults.model_options);
        setScenarios(scenarioPayload.scenarios);
        setSelectedScenarioIds(scenarioPayload.scenarios.map((scenario: Scenario) => scenario.id));
      })
      .catch(() => {
        setStatusKey("apiOffline");
      });
  }, []);

  useEffect(() => {
    setModelTest({ provider: selectedProviderId, status: "idle", message: "" });
  }, [selectedProviderId]);

  const activeResult = useMemo(() => {
    return result?.results.find((item) => item.scenario.id === activeScenarioId) ?? result?.results[0] ?? null;
  }, [activeScenarioId, result]);

  const kpis = useMemo(() => {
    if (!result?.comparison?.length || !hasAnalysisWindow(result.parameters)) return [];
    const bestWellbeing = [...result.comparison].sort((a, b) => numberValue(b.avg_wellbeing) - numberValue(a.avg_wellbeing))[0];
    const bestFood = [...result.comparison].sort((a, b) => numberValue(b.avg_food_allocated) - numberValue(a.avg_food_allocated))[0];
    const fairest = [...result.comparison].sort((a, b) => numberValue(a.social_gini_index) - numberValue(b.social_gini_index))[0];
    return [
      [t.bestWellbeing, `${bestWellbeing.scenario_id} ${numberValue(bestWellbeing.avg_wellbeing).toFixed(1)}`],
      [t.bestFood, `${bestFood.scenario_id} ${numberValue(bestFood.avg_food_allocated).toFixed(2)}`],
      [t.fairest, `${fairest.scenario_id} ${numberValue(fairest.social_gini_index).toFixed(3)}`],
      [t.minimumSurvival, `${numberValue(result.comparison[0]?.minimum_survival_rate).toFixed(2)}-${Math.max(...result.comparison.map((row) => numberValue(row.minimum_survival_rate))).toFixed(2)}`],
      [t.shellBalance, numberValue(result.comparison[0]?.avg_shell_balance).toFixed(2)],
      [t.tradeVolume, numberValue(result.comparison[0]?.total_trade_volume_meals).toFixed(1)],
    ];
  }, [result, t]);

  function updateParam(key: string, value: number) {
    setParams((current) => ({ ...current, [key]: value }));
  }

  function updateParamValue(key: string, value: number | string | boolean) {
    setParams((current) => ({ ...current, [key]: value }));
  }

  function toggleScenario(id: string) {
    setSelectedScenarioIds((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      return next.length ? next : current;
    });
  }

  async function testModelRoute() {
    const providerId = selectedProviderId;
    setModelTest({ provider: providerId, status: "testing", message: "" });
    try {
      const response = await fetch(`${apiBase}/api/model-test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: providerId, parameters: params }),
      });
      const payload = await response.json();
      const message = String(payload.message || payload.error || "");
      if (!response.ok || !payload.ok) {
        setModelTest({
          provider: providerId,
          status: "fail",
          message: message || "model route test failed",
          latency_ms: Number(payload.latency_ms) || undefined,
        });
        return;
      }
      setModelTest({
        provider: providerId,
        status: "ok",
        message: `${message || "model route is healthy"}${payload.latency_ms ? ` (${payload.latency_ms}ms)` : ""}`,
        latency_ms: Number(payload.latency_ms) || undefined,
      });
    } catch (error) {
      setModelTest({
        provider: providerId,
        status: "fail",
        message: error instanceof Error ? error.message : "model route test failed",
      });
    }
  }

  async function run(resume = false) {
    runAbortRef.current?.abort();
    const controller = new AbortController();
    runAbortRef.current = controller;
    abortReasonRef.current = null;
    setLoading(true);
    setErrorMessage("");
    setStatusKey("running");
    pausedRef.current = false;
    completedRef.current = false;
    const scopeIds = resume && checkpoint ? checkpoint.ids : selectedScenarioIds;
    const scopeParams = resume && checkpoint ? checkpoint.parameters : params;
    const ticks = Math.max(1, Number(scopeParams.ticks));
    const replications = Math.max(1, Number(scopeParams.replications));
    runScopeRef.current = { ids: scopeIds, ticks, replications };
    const completed = resume && checkpoint ? ((checkpoint.replication * scopeIds.length + checkpoint.scenario_index) * ticks + checkpoint.tick) : 0;
    setRunProgress({ completed, total: scopeIds.length * replications * ticks, scenario: resume && checkpoint ? scopeIds[checkpoint.scenario_index] ?? "" : "", tick: resume && checkpoint ? checkpoint.tick : 0, replication: resume && checkpoint ? checkpoint.replication + 1 : 1 });
    setView("home");
    setIsControlPanelCollapsed(true);
    try {
      const response = await fetch(`${apiBase}/${resume ? "api/resume-stream" : "api/run-stream"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ scenario_ids: selectedScenarioIds, parameters: params }),
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.error || "run failed");
      }
      if (!response.body) throw new Error("Streaming is not supported by this browser.");
      await readRunStream(response.body);
      if (!pausedRef.current && !completedRef.current) throw new Error(language === "zh" ? "连接已中断，可从检查点恢复" : "Connection interrupted; resume from checkpoint");
      if (completedRef.current) setStatusKey("complete");
    } catch (error) {
      if (abortReasonRef.current || isAbortError(error)) {
        setErrorMessage("");
        setStatusKey(abortReasonRef.current === "reset" ? "reset" : "stopped");
      } else {
        setErrorMessage(error instanceof Error ? error.message : "");
        setStatusKey("error");
      }
      void fetch(`${apiBase}/api/checkpoint`).then((response) => response.json()).then((data: Checkpoint) => { if (data.available && data.status !== "complete") setCheckpoint(data); }).catch(() => undefined);
    } finally {
      if (runAbortRef.current === controller) {
        runAbortRef.current = null;
      }
      abortReasonRef.current = null;
      setLoading(false);
    }
  }

  function stopSimulation() {
    abortReasonRef.current = "stop";
    runAbortRef.current?.abort();
    runAbortRef.current = null;
    void fetch(`${apiBase}/api/stop`, { method: "POST" }).catch(() => undefined);
    setErrorMessage("");
    setStatusKey("stopped");
    setLoading(false);
    setView("home");
  }

  async function readRunStream(body: ReadableStream<Uint8Array>) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (value) {
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "error") {
            applyStreamEvent(event);
            throw new Error(event.error || "run failed");
          }
          applyStreamEvent(event);
        }
      }
      if (done) break;
    }
    const tail = buffer.trim();
    if (tail) {
      const event = JSON.parse(tail) as StreamEvent;
      if (event.type === "error") {
        applyStreamEvent(event);
        throw new Error(event.error || "run failed");
      }
      applyStreamEvent(event);
    }
  }

  function applyStreamEvent(event: StreamEvent) {
    if (event.type === "paused") {
      pausedRef.current = true;
      setCheckpoint(event.checkpoint ?? null);
      setStatusKey("paused");
      setErrorMessage(event.error || "");
      return;
    }
    if (event.type === "batch_start") {
      setResult({
        parameters: event.parameters ?? params,
        scenarios: event.scenarios ?? scenarios,
        results: [],
        comparison: [],
        model_status: event.model_status ?? emptyModelStatus(String(params.llm_provider ?? "rule")),
      });
      return;
    }
    if (event.type === "scenario_start" && event.scenario) {
      setRunProgress((current) => ({ ...current, scenario: event.scenario!.id, tick: 0, replication: event.replication ?? 1 }));
      setActiveScenarioId(event.scenario.id);
      setResult((current) => upsertScenario(current, event.scenario!, emptyScenarioResult(event.scenario!, current?.model_status ?? emptyModelStatus(String(params.llm_provider ?? "rule")))));
      return;
    }
    if (event.type === "progress" && event.scenario_id && event.tick !== undefined) {
      const { ids, ticks } = runScopeRef.current;
      const scenarioIndex = ids.indexOf(event.scenario_id);
      if (scenarioIndex >= 0) {
        const completed = (((event.replication ?? 1) - 1) * ids.length + scenarioIndex) * ticks + event.tick;
        setRunProgress((current) => ({ ...current, completed: Math.min(current.total, completed), scenario: event.scenario_id!, tick: event.tick!, replication: event.replication ?? 1 }));
      }
      return;
    }
    if (event.type === "log" && event.log && event.target) {
      setResult((current) => appendScenarioLog(current, event.log!, event.target!, scenarios, params));
      return;
    }
    if (event.type === "error" && !event.logged) {
      const scenarioId = event.scenario_id ?? activeScenarioId ?? selectedScenarioIds[0] ?? "S1";
      setResult((current) => appendScenarioLog(
        current,
        {
          tick: 0,
          scenario_id: scenarioId,
          level: "error",
          event: "simulation_error",
          message: `运行错误: ${event.error || "run failed"}`,
        },
        "system_logs",
        scenarios,
        params,
      ));
      return;
    }
    if (event.type === "scenario_result" && event.result && "scenario" in event.result) {
      const scenarioResult = event.result as ScenarioResult;
      setResult((current) => upsertScenario(current, scenarioResult.scenario, scenarioResult));
      return;
    }
    if (event.type === "complete" && event.result && "comparison" in event.result) {
      completedRef.current = true;
      setCheckpoint(null);
      setRunProgress((current) => ({ ...current, completed: current.total }));
      const batchResult = event.result as BatchResult;
      setResult(batchResult);
      setActiveScenarioId(batchResult.results[0]?.scenario.id ?? "S1");
    }
  }

  function resetSimulation() {
    runAbortRef.current?.abort();
    runAbortRef.current = null;
    abortReasonRef.current = "reset";
    void fetch(`${apiBase}/api/stop`, { method: "POST" }).catch(() => undefined);
    setResult(null);
    setRunProgress({ completed: 0, total: 0, scenario: "", tick: 0, replication: 1 });
    setActiveScenarioId(selectedScenarioIds[0] ?? scenarios[0]?.id ?? "S1");
    setErrorMessage("");
    setStatusKey("reset");
    setView("home");
    setIsControlPanelCollapsed(false);
  }

  function toggleLanguage() {
    setLanguage((current) => {
      const next = current === "zh" ? "en" : "zh";
      if (typeof window !== "undefined") {
        try { window.localStorage.setItem("morality_happiness_language", next); } catch { /* Offline files may restrict storage. */ }
      }
      return next;
    });
  }

  function downloadJson() {
    if (!result) return;
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    const scenarioIds = [...new Set(result.results.map((row) => row.scenario.id))].sort();
    const dateParts = new Intl.DateTimeFormat("en", {
      timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const datePart = (type: string) => dateParts.find((part) => part.type === type)?.value ?? "";
    const date = `${datePart("year")}${datePart("month")}${datePart("day")}`;
    const { ticks, replications = 1, population_size } = result.parameters;
    anchor.download = `${scenarioIds.join("")}_${ticks}_${replications}_${population_size}_${date}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function importExperiment(file: File) {
    setImporting(true);
    setImportError("");
    try {
      const imported = parseExperiment(await file.text()) as BatchResult;
      setResult(imported);
      setParams({ ...defaultParams, ...imported.parameters });
      setSelectedScenarioIds(imported.results.map((row) => row.scenario.id));
      setActiveScenarioId(imported.results[0].scenario.id);
      setStatusKey("complete");
      setErrorMessage("");
      const ticks = Math.max(1, Number(imported.parameters.ticks));
      const repeats = Math.max(1, Number(imported.parameters.replications ?? 1));
      const total = ticks * repeats * imported.results.length;
      setRunProgress({ completed: total, total, scenario: imported.results[0].scenario.id, tick: ticks, replication: repeats });
      setIsControlPanelCollapsed(true);
      setView("analysis");
    } catch {
      setImportError(language === "zh" ? "导入失败：请选择本系统导出的完整 JSON 实验结果，文件需包含参数、场景结果和对比数据。原结果已保留。" : "Import failed: choose a complete experiment JSON exported by this app, including parameters, results and comparison. Your existing results are preserved.");
    } finally {
      setImporting(false);
      if (importInputRef.current) importInputRef.current.value = "";
    }
  }

  const importControl = <>
    <input ref={importInputRef} type="file" accept=".json,application/json" hidden aria-label={language === "zh" ? "选择实验结果 JSON" : "Choose experiment JSON"} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importExperiment(file); }} />
    <button className="icon-button ghost text-button" disabled={loading || importing} onClick={() => importInputRef.current?.click()} title={language === "zh" ? "导入实验结果 JSON" : "Import experiment JSON"}>
      <Upload size={18} /><span>{importing ? (language === "zh" ? "导入中…" : "Importing…") : (language === "zh" ? "导入" : "Import")}</span>
    </button>
  </>;

  async function exportAnalysisHtml() {
    if (!result) return;
    setExporting(true);
    setExportError("");
    try {
      const html = await createHtmlReport(result, language, activeScenarioId);
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      downloadUrl(url, "morality_happiness_analysis.html");
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError(language === "zh" ? "HTML 报告导出失败，请刷新页面后重试。" : "HTML export failed. Refresh the page and try again.");
    } finally {
      setExporting(false);
    }
  }

  const statusLabel = errorMessage || (statusKey === "paused" ? (language === "zh" ? "已暂停，可从检查点恢复" : "Paused — checkpoint available") : statusKey === "reset" ? t.resetDone : t[statusKey]);
  const canOpenAnalysis = statusKey === "complete" && !loading && Boolean(result?.comparison?.length);
  const currentModelTestStatus = modelTest.provider === selectedProviderId ? modelTest.status : "idle";
  const modelTestTitle = modelTest.provider === selectedProviderId && modelTest.message ? modelTest.message : t.testRoute;

  if (view === "analysis" && result) {
    return (
      <main className="app-shell">
        <header className="topbar">
          <div>
            <p className="eyebrow">Morality Happiness Lab{savedReport ? (language === "zh" ? " · 离线实验报告" : " · Offline experiment report") : ""}</p>
            <h1>{t.analysisTitle}</h1>
          </div>
          <div className="run-cluster">
            <button className="icon-button ghost language-button" onClick={toggleLanguage} title={t.switchLanguage}>
              <Languages size={18} />
              <span>{language === "zh" ? "EN" : "中"}</span>
            </button>
            {importControl}
            <button className="icon-button ghost text-button" onClick={exportAnalysisHtml} disabled={exporting} title={language === "zh" ? "导出可离线查看的 HTML 报告" : "Export offline HTML report"}>
              <Download size={18} />
              <span>{exporting ? (language === "zh" ? "导出中…" : "Exporting…") : t.exportResult}</span>
            </button>
            {savedReport ? <button className="icon-button ghost text-button" onClick={downloadJson}><Download size={18} /><span>{language === "zh" ? "导出 JSON" : "Export JSON"}</span></button> : <button className="icon-button" onClick={() => setView("home")} title={t.back}>
              <ArrowLeft size={18} />
              <span>{t.back}</span>
            </button>}
          </div>
        </header>

        {importError && <p className="analysis-warning" role="alert">{importError}</p>}
        {exportError && <p className="analysis-warning" role="alert">{exportError}</p>}
        <section className="analysis-page">
          {!hasAnalysisWindow(result.parameters) && <div className="analysis-warning" role="status">
            {language === "zh" ? `无有效分析数据：实验共 ${result.parameters.ticks} 轮，热身期 ${result.parameters.burn_in_ticks} 轮。请在参数中将热身期设得小于总轮数后重新运行。逐轮趋势与分组记录仍可查看。` : `No analysis data: ${result.parameters.ticks} ticks and ${result.parameters.burn_in_ticks} warm-up ticks. Set a shorter warm-up and rerun. Per-tick trends and group records remain available.`}
          </div>}
          <div className="chart-grid analysis-grid">
            <section className="surface large">
              <div className="section-heading">
                <Activity size={18} />
                <h2>{t.comparison}</h2>
              </div>
              <ComparisonBars result={result} language={language} />
            </section>

            <section className="surface">
              <div className="section-heading">
                <h2>{t.fitHeatmap}</h2>
              </div>
              <MoralHeatmap result={result} language={language} />
            </section>

            <section className="surface analysis-wide">
              <div className="section-heading">
                <h2>{language === "zh" ? "幸福感评价" : "Wellbeing evaluation"}</h2>
              </div>
              <WellbeingAnalysis result={result} language={language} />
            </section>

            <section className="surface analysis-wide">
              <div className="section-heading">
                <h2>{t.economyComparison}</h2>
              </div>
              {hasAnalysisWindow(result.parameters) ? <EconomyComparison result={result} language={language} /> : <NoAnalysisData language={language} />}
            </section>

            <section className="surface analysis-wide">
              <div className="section-heading">
                <h2>{t.roleComparison}</h2>
              </div>
              {hasAnalysisWindow(result.parameters) ? <RoleScenarioPanels result={result} language={language} /> : <NoAnalysisData language={language} />}
            </section>

            <section className="surface analysis-wide">
              <div className="section-heading">
                <h2>{t.roleMobility}</h2>
              </div>
              <RoleScenarioPanels result={result} language={language} events />
            </section>

            <section className="surface">
              <div className="section-heading">
                <h2>{t.moralFood}</h2>
              </div>
              <MoralBars result={result} metric="avg_food_allocated" language={language} />
            </section>

            <section className="surface">
              <div className="section-heading">
                <h2>{t.moralWellbeing}</h2>
              </div>
              <MoralBars result={result} metric="avg_wellbeing" language={language} />
            </section>

            <section className="surface analysis-wide">
              <div className="section-heading">
                <h2>{t.wellbeingTrend}</h2>
              </div>
              <div className="wellbeing-dynamics-grid">
                <WellbeingScenarioTrend rows={result.results} warmup={numberValue(result.parameters.burn_in_ticks)} language={language} fixedMetric="avg_wellbeing" />
                <WellbeingScenarioTrend rows={result.results} warmup={numberValue(result.parameters.burn_in_ticks)} language={language} fixedMetric="minimum_survival_rate" />
              </div>
            </section>

            <section className="surface network-surface analysis-wide">
              <div className="section-heading">
                <Network size={18} /><h2>{t.groupNetwork}</h2>
              </div>
              <div className="group-comparison-grid">
                {["S2", "S5"].map((id) => {
                  const item = result.results.find((row) => row.scenario.id === id) ?? null;
                  return <section className="group-comparison-card" key={id} aria-label={`${id} ${t.groupNetwork}`}>
                    <h3><span>{id}</span>{language === "zh" ? (id === "S2" ? "匮乏 · 抱团行动" : "丰裕 · 抱团行动") : (id === "S2" ? "Scarcity · Group hunting" : "Abundance · Group hunting")}</h3>
                    {item ? <GroupNetwork result={item} language={language} sizeScale={Math.max(1, ...result.results.flatMap((row) => row.group_records.map((record) => numberValue(record.size))))} /> : <div className="analysis-empty">{language === "zh" ? `${id} 未在本次实验中运行。` : `${id} was not run in this experiment.`}</div>}
                  </section>;
                })}
              </div>
              <p className="group-comparison-note">{language === "zh" ? "默认展示最后一个有记录的轮次，可切换已保留的历史轮次。S1、S4 为强组织总体行动，S3、S6 为各自行动，不包含抱团分组。" : "Defaults to the last recorded tick; retained earlier ticks can be selected. S1/S4 use organized collective action; S3/S6 use individual action and have no hunting groups."}{Number(result.parameters.replications) > 1 ? (language === "zh" ? "多次重复实验展示第 1 次重复的结构。" : "For repeated experiments, the structure shown is from replication 1.") : ""}</p>
            </section>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Morality Happiness Lab</p>
          <h1>{t.title}</h1>
        </div>
        <div className="run-cluster">
          <span className="status-pill">{statusLabel}</span>
          <button className="icon-button ghost reset-button" onClick={resetSimulation} title={t.reset}>
            <RotateCcw size={18} />
            <span>{t.reset}</span>
          </button>
          <button className="icon-button ghost stop-button" onClick={stopSimulation} disabled={!loading} title={t.stop}>
            <CircleStop size={18} />
            <span>{t.stop}</span>
          </button>
          <button className="icon-button ghost language-button" onClick={toggleLanguage} title={t.switchLanguage}>
            <Languages size={18} />
            <span>{language === "zh" ? "EN" : "中"}</span>
          </button>
          {checkpoint && <button className="icon-button ghost resume-button" onClick={() => void run(true)} disabled={loading || importing}>
            <RefreshCw size={18} /><span>{language === "zh" ? "恢复实验" : "Resume"}</span>
          </button>}
          <button className="icon-button" onClick={() => void run()} disabled={loading || importing} title={t.run}>
            {loading ? <RefreshCw className="spin" size={18} /> : <Play size={18} />}
            <span>{t.run}</span>
          </button>
          {importControl}
          <button className="icon-button ghost text-button export-data-button" onClick={downloadJson} disabled={!result} title={t.downloadJson}>
            <Download size={18} />
            <span>{t.exportButton}</span>
          </button>
        </div>
      </header>

      {importError && <p className="analysis-warning" role="alert">{importError}</p>}
      <section className={`workspace ${isControlPanelCollapsed ? "parameters-collapsed" : ""}`}>
        <aside className={`control-panel ${isControlPanelCollapsed ? "is-collapsed" : ""}`}>
          <button
            type="button"
            className="control-panel-toggle"
            onClick={() => setIsControlPanelCollapsed((current) => !current)}
            title={isControlPanelCollapsed ? t.expandParams : t.collapseParams}
            aria-label={isControlPanelCollapsed ? t.expandParams : t.collapseParams}
          >
            {isControlPanelCollapsed ? <ChevronRight size={21} /> : <ChevronLeft size={21} />}
            <span>{isControlPanelCollapsed ? t.expandButton : t.collapseButton}</span>
          </button>
          <div className="panel-title">
            <SlidersHorizontal size={18} />
            <span>{t.params}</span>
          </div>
          <div className="select-control model-selector">
            <div className="model-control-header">
              <span>{t.model}</span>
              <button
                type="button"
                className={`model-test-button ${currentModelTestStatus}`}
                onClick={testModelRoute}
                disabled={currentModelTestStatus === "testing"}
                title={modelTestTitle}
              >
                <span className="model-test-light" />
                <span>{modelTestLabel(currentModelTestStatus, t)}</span>
              </button>
            </div>
            <select
              value={selectedProviderId}
              onChange={(event) => updateParamValue("llm_provider", event.target.value)}
            >
              {modelOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {modelOptionTitle(option)}
                </option>
              ))}
            </select>
          </div>
          <div className="model-note">
            {result?.model_status
              ? `${result.model_status.framework}/${result.model_status.provider}: ${result.model_status.reason}`
              : selectedModelDescription(modelOptions, String(params.llm_provider ?? "rule"))}
          </div>
          <div className="scenario-section-title">实验情景</div>
          <div className="scenario-grid">
            {scenarios.map((scenario) => (
              <button
                key={scenario.id}
                className={selectedScenarioIds.includes(scenario.id) ? "scenario-chip active" : "scenario-chip"}
                onClick={() => toggleScenario(scenario.id)}
              >
                <strong>{scenario.id}</strong>
                <span>{language === "en" ? scenarioNameEn[scenario.id] ?? scenario.name : scenario.name}</span>
              </button>
            ))}
          </div>
          <ParamControl label={t.ticks} value={numberValue(params.ticks)} min={10} max={1120} step={28} onChange={(value) => updateParam("ticks", value)} />
          <ParamControl label={language === "zh" ? "热身期（轮）" : "Warm-up ticks"} value={numberValue(params.burn_in_ticks)} min={0} max={Math.max(0, numberValue(params.ticks))} step={1} onChange={(value) => updateParam("burn_in_ticks", value)} />
          <ParamControl label={t.replications} value={numberValue(params.replications)} min={1} max={100} step={1} onChange={(value) => updateParam("replications", value)} />
          {numberValue(params.burn_in_ticks) >= numberValue(params.ticks) && <div className="warmup-warning" role="status">{language === "zh" ? "热身期不小于总轮数：本次实验将没有热身期后的分析数据。请减少热身期或增加轮数。" : "Warm-up covers all ticks: no post-warm-up analysis data will be available. Reduce warm-up or increase ticks."}</div>}
          <ParamControl label={t.population} value={numberValue(params.population_size)} min={24} max={240} step={12} onChange={(value) => updateParam("population_size", value)} />
          <ParamControl label={t.foodScale} value={numberValue(params.food_scale)} min={0.8} max={3.2} step={0.05} onChange={(value) => updateParam("food_scale", value)} />
          <ParamControl label={t.scarcityMultiplier} value={numberValue(params.scarcity_resource_multiplier)} min={0} max={5} step={0.05} onChange={(value) => updateParam("scarcity_resource_multiplier", value)} />
          <ParamControl label={t.abundanceMultiplier} value={numberValue(params.abundance_resource_multiplier)} min={0} max={5} step={0.05} onChange={(value) => updateParam("abundance_resource_multiplier", value)} />
          <ParamControl label={t.lambdaC} value={numberValue(params.lambda_c)} min={0} max={0.8} step={0.02} onChange={(value) => updateParam("lambda_c", value)} />
          <ParamControl label={t.lambdaG} value={numberValue(params.lambda_g)} min={0} max={0.8} step={0.02} onChange={(value) => updateParam("lambda_g", value)} />
          <ParamControl label={t.envVolatility} value={numberValue(params.environment_volatility)} min={0} max={0.5} step={0.01} onChange={(value) => updateParam("environment_volatility", value)} />
          <ParamControl label={t.moralWeight} value={numberValue(params.moral_consistency_weight)} min={0.05} max={0.45} step={0.01} onChange={(value) => updateParam("moral_consistency_weight", value)} />
          <ParamControl label={t.autonomyWeight} value={numberValue(params.autonomy_weight)} min={0.05} max={0.35} step={0.01} onChange={(value) => updateParam("autonomy_weight", value)} />
          <ParamControl label={t.relationMemory} value={numberValue(params.relationship_memory_weight)} min={0} max={1} step={0.01} onChange={(value) => updateParam("relationship_memory_weight", value)} />
          <ParamControl label={t.moralAdaptation} value={numberValue(params.moral_adaptation_rate)} min={0} max={0.2} step={0.005} onChange={(value) => updateParam("moral_adaptation_rate", value)} />
          <div className="scenario-section-title">{t.economy}</div>
          <ToggleControl label={t.tradeEnabled} value={Boolean(params.trade_enabled)} onChange={(value) => updateParamValue("trade_enabled", value)} />
          <ToggleControl label={t.rankEnabled} value={Boolean(params.rank_enabled)} onChange={(value) => updateParamValue("rank_enabled", value)} />
          <ToggleControl label={t.rankSplitEnabled} value={Boolean(params.rank_split_enabled)} onChange={(value) => updateParamValue("rank_split_enabled", value)} />
          <ToggleControl label={t.promotionEnabled} value={Boolean(params.promotion_enabled)} onChange={(value) => updateParamValue("promotion_enabled", value)} />
          <label className="select-control">
            <span>{t.reliefSource}</span>
            <select value={String(params.relief_source ?? "external")} onChange={(event) => updateParamValue("relief_source", event.target.value)}>
              <option value="external">{language === "zh" ? "外部援助（记账）" : "External aid (accounted)"}</option>
              <option value="public">{language === "zh" ? "公共粮仓" : "Public granary"}</option>
              <option value="none">{language === "zh" ? "不救济" : "No relief"}</option>
            </select>
          </label>
          <ParamControl label={t.publicFoodReserve} value={numberValue(params.public_food_reserve)} min={0} max={1000} step={10} onChange={(value) => updateParam("public_food_reserve", value)} />
          <ParamControl label={t.initialShells} value={numberValue(params.initial_shells)} min={0} max={100} step={1} onChange={(value) => updateParam("initial_shells", value)} />
          <ParamControl label={t.shellPrice} value={numberValue(params.shell_base_price)} min={0.1} max={10} step={0.1} onChange={(value) => updateParam("shell_base_price", value)} />
          <ParamControl label={t.tradeSafety} value={numberValue(params.trade_safety_buffer)} min={0.5} max={4} step={0.1} onChange={(value) => updateParam("trade_safety_buffer", value)} />
          <ParamControl label={t.chiefWeight} value={numberValue(params.chief_share_weight)} min={0} max={10} step={0.5} onChange={(value) => updateParam("chief_share_weight", value)} />
          <ParamControl label={t.chieftainWeight} value={numberValue(params.chieftain_share_weight)} min={0} max={10} step={0.5} onChange={(value) => updateParam("chieftain_share_weight", value)} />
          <ParamControl label={t.hunterWeight} value={numberValue(params.hunter_share_weight)} min={0} max={10} step={0.5} onChange={(value) => updateParam("hunter_share_weight", value)} />
          <ParamControl label={t.chiefLeadershipShare} value={numberValue(params.chief_leadership_share)} min={0} max={0.5} step={0.01} onChange={(value) => updateParam("chief_leadership_share", value)} />
          <ParamControl label={t.chieftainSlots} value={numberValue(params.chieftain_slots)} min={1} max={20} step={1} onChange={(value) => updateParam("chieftain_slots", value)} />
          <ParamControl label={t.huntersPerChieftain} value={numberValue(params.hunters_per_chieftain)} min={1} max={40} step={1} onChange={(value) => updateParam("hunters_per_chieftain", value)} />
          <ParamControl label={t.promotionPeriod} value={numberValue(params.promotion_period)} min={1} max={200} step={1} onChange={(value) => updateParam("promotion_period", value)} />
          <ParamControl label={t.shellPromotionWeight} value={numberValue(params.promotion_shell_weight)} min={0} max={1} step={0.05} onChange={(value) => updateParam("promotion_shell_weight", value)} />
          <ParamControl label={t.huntingPromotionWeight} value={numberValue(params.promotion_hunting_weight)} min={0} max={1} step={0.05} onChange={(value) => updateParam("promotion_hunting_weight", value)} />
        </aside>

        <section className="dashboard">
          <div className="run-progress-card">
            <div className="run-progress-status"><span>{t.state}</span><strong>{loading || result?.comparison?.length ? statusLabel : t.waiting}</strong></div>
            <HuntingAnimation running={loading} />
            <div className="run-progress-detail" role="progressbar" aria-label={language === "zh" ? "实验进度" : "Experiment progress"} aria-valuemin={0} aria-valuemax={100} aria-valuenow={runProgress.total ? Math.round(runProgress.completed / runProgress.total * 100) : 0}>
              <div className="run-progress-heading"><span>{language === "zh" ? "实验进度" : "Experiment progress"}</span><strong>{runProgress.total ? Math.round(runProgress.completed / runProgress.total * 100) : 0}%</strong></div>
              <div className="run-progress-track"><div className="run-progress-fill" style={{ width: `${runProgress.total ? runProgress.completed / runProgress.total * 100 : 0}%` }} /></div>
              <small>{runProgress.scenario ? `${runProgress.scenario} · ${language === "zh" ? `第 ${runProgress.tick}/${params.ticks} 轮` : `Tick ${runProgress.tick}/${params.ticks}`}${Number(params.replications) > 1 ? ` · ${language === "zh" ? `重复 ${runProgress.replication}/${params.replications}` : `Repeat ${runProgress.replication}/${params.replications}`}` : ""}` : language === "zh" ? "尚未开始" : "Not started"}</small>
            </div>
          </div>
          {kpis.length > 0 && <div className="kpi-row">
            {kpis.map(([label, value]) => (
              <div className="kpi" key={label}>
                <span>{label}</span>
                <KpiValue value={value} />
              </div>))}
          </div>}

          <section className="surface log-surface">
            <div className="section-heading with-tabs">
              <div className="heading-left">
                <TerminalSquare size={18} />
                <h2>{t.systemLog}</h2>
              </div>
              <div className="log-meta">
                {activeResult ? `${activeResult.scenario.id} · ${(activeResult.system_logs?.length ?? 0) + (activeResult.agent_logs?.length ?? 0)} ${t.entries}` : t.notRun}
              </div>
            </div>
            <SystemLog result={activeResult} language={language} />
          </section>

          <EconomySummary result={activeResult} language={language} />
        </section>

        <div className="analysis-cta-row">
          <button
            className="icon-button analysis-button"
            onClick={() => setView("analysis")}
            disabled={!canOpenAnalysis}
            title={t.analysisButton}
          >
            <Activity size={18} />
            <span>{t.analysisButton}</span>
          </button>
        </div>
      </section>
    </main>
  );
}

function selectedModelDescription(options: ModelOption[], selectedId: string) {
  const selected = options.find((option) => option.id === selectedId) ?? options[0];
  return `${selected.label}: ${selected.description}`;
}

function KpiValue({ value }: { value: string }) {
  const match = value.match(/^(S\d+)\s+(.+)$/);
  if (!match) return <strong className="kpi-value">{value}</strong>;
  return (
    <strong className="kpi-value">
      <span className="kpi-scenario">{match[1]}</span>
      <span className="kpi-number">{match[2]}</span>
    </strong>
  );
}

function ToggleControl({ label, value, onChange }: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="toggle-control">
      <span>{label}</span>
      <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />
      <span className="toggle-track" aria-hidden="true"><span /></span>
    </label>
  );
}

function EconomySummary({ result, language }: { result: ScenarioResult | null; language: Language }) {
  const t = copy[language];
  const trade = result?.trade_metrics ?? {};
  const roles = result?.role_metrics ?? {};
  const society = result?.society_metrics ?? {};
  const foodAccounting = result?.food_accounting ?? {};
  const roleOrder = ["chief", "chieftain", "hunter"];
  return (
    <section className="surface economy-surface">
      <div className="section-heading">
        <h2>{t.economySummary}</h2>
        {result?.hierarchy?.chief_id !== undefined && (
          <span className="log-meta">{t.chief} A{result.hierarchy.chief_id}</span>
        )}
      </div>
      <div className="economy-kpis">
        <div><span>{t.shellBalance}</span><strong>{numberValue(trade.avg_shell_balance).toFixed(2)}</strong></div>
        <div><span>{t.shellGini}</span><strong>{numberValue(trade.shell_gini_index).toFixed(3)}</strong></div>
        <div><span>{t.tradeVolume}</span><strong>{numberValue(trade.total_trade_volume_meals).toFixed(1)}</strong></div>
        <div><span>{t.participationRate}</span><strong>{(numberValue(trade.trade_participation_rate) * 100).toFixed(0)}%</strong></div>
        <div><span>{t.supplyRatio}</span><strong>{numberValue(society.realized_supply_ratio).toFixed(3)} / {result?.scenario.target_supply_ratio.toFixed(3) ?? "—"}</strong></div>
        <div><span>{t.unfundedDemand}</span><strong>{numberValue(trade.unfunded_demand_meals).toFixed(1)}</strong></div>
        <div><span>{t.externalRelief}</span><strong>{numberValue(foodAccounting.external_relief_total).toFixed(1)}</strong></div>
        <div><span>{t.publicRelief}</span><strong>{numberValue(foodAccounting.public_relief_total).toFixed(1)}</strong></div>
        <div><span>{t.foodLedger}</span><strong>{numberValue(foodAccounting.balance_error).toExponential(1)}</strong></div>
        <div><span>{t.promotions}</span><strong>{result?.promotion_events?.length ?? 0}</strong></div>
        <div><span>{language === "zh" ? "自身幸福度" : "Living-condition wellbeing"}</span><strong>{typeof society.avg_objective_wellbeing === "number" ? society.avg_objective_wellbeing.toFixed(1) : "—"}</strong></div>
        <div><span>{language === "zh" ? "他人评价幸福度" : "Peer-perceived wellbeing"}</span><strong>{typeof society.avg_peer_perceived_wellbeing === "number" ? society.avg_peer_perceived_wellbeing.toFixed(1) : "—"}</strong></div>
      </div>
      <div className="role-grid">
        {roleOrder.map((role) => {
          const metric = roles[role] ?? {};
          const roleLabel = role === "chief" ? t.chief : role === "chieftain" ? t.chieftain : t.hunter;
          return (
            <div className={`role-card role-${role}`} key={role}>
              <div className="role-card-title"><strong>{roleLabel}</strong><span>{numberValue(metric.population).toFixed(0)} {t.populationCount}</span></div>
              <span>{t.roleShells} {numberValue(metric.avg_shell_balance).toFixed(2)}</span>
              <span>{t.roleFood} {numberValue(metric.avg_food_allocated).toFixed(2)}</span>
              <span>{t.roleConsumed} {numberValue(metric.avg_food_consumed).toFixed(2)}</span>
              <span>{t.roleWellbeing} {numberValue(metric.avg_wellbeing).toFixed(1)}</span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function modelTestLabel(status: ModelTestStatus, t: Record<string, string>) {
  if (status === "testing") return t.modelTestTesting;
  if (status === "ok") return t.modelTestOk;
  if (status === "fail") return t.modelTestFail;
  return t.modelTestIdle;
}

function emptyModelStatus(provider: string): ModelStatus {
  return {
    framework: "",
    provider,
    model: "",
    base_url: "",
    active: true,
    using_fallback: false,
    reason: "",
  };
}

function emptyScenarioResult(scenario: Scenario, modelStatus: ModelStatus): ScenarioResult {
  return {
    scenario,
    model_status: modelStatus,
    society_metrics: {},
    moral_type_metrics: {},
    group_metrics: {},
    time_series: [],
    system_logs: [],
    agent_logs: [],
    group_records: [],
  };
}

function upsertScenario(current: BatchResult | null, scenario: Scenario, scenarioResult: ScenarioResult): BatchResult {
  const base: BatchResult = current ?? {
    parameters: {},
    scenarios: [scenario],
    results: [],
    comparison: [],
    model_status: scenarioResult.model_status,
  };
  const nextScenarios = base.scenarios.some((item) => item.id === scenario.id)
    ? base.scenarios
    : [...base.scenarios, scenario];
  const index = base.results.findIndex((item) => item.scenario.id === scenario.id);
  const nextResults = index >= 0
    ? base.results.map((item, itemIndex) => (itemIndex === index ? scenarioResult : item))
    : [...base.results, scenarioResult];
  return { ...base, scenarios: nextScenarios, results: nextResults };
}

function appendScenarioLog(
  current: BatchResult | null,
  log: LogEntry,
  target: "system_logs" | "agent_logs",
  fallbackScenarios: Scenario[],
  params: Parameters,
): BatchResult | null {
  const scenario = current?.scenarios.find((item) => item.id === log.scenario_id)
    ?? fallbackScenarios.find((item) => item.id === log.scenario_id);
  if (!scenario) return current;
  const modelStatus = current?.model_status ?? emptyModelStatus(String(params.llm_provider ?? "rule"));
  const existing = current?.results.find((item) => item.scenario.id === log.scenario_id)
    ?? emptyScenarioResult(scenario, modelStatus);
  const nextScenarioResult = {
    ...existing,
    [target]: [...existing[target], { ...log, received_at: log.received_at ?? new Date().toISOString() }],
  };
  return upsertScenario(current, scenario, nextScenarioResult);
}

function downloadUrl(url: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
}

function modelOptionTitle(option: ModelOption) {
  if (option.id === "deepseek" || option.id === "local-deepseek") return option.label;
  return `${option.label} · ${option.model}`;
}

function moralLabel(label: string | undefined, fallback: string, language: Language) {
  const raw = label || fallback;
  return language === "en" ? moralLabelEn[fallback] ?? moralLabelEn[raw] ?? raw : raw;
}

function actionLabel(action: string | undefined, language: Language) {
  if (!action || language === "zh") return action;
  if (action === "休息恢复/等待救济") return "Rest / wait for relief";
  if (action === "服从强组织分工并参与集体狩猎") return "Follow organized division and join collective hunt";
  if (action === "独自探索并个人狩猎") return "Explore alone and hunt individually";
  const groupMatch = action.match(/^加入群体 (.+) 进行抱团狩猎$/);
  if (groupMatch) {
    const groupId = groupMatch[1] === "未分组" ? "ungrouped" : groupMatch[1];
    return `Join group ${groupId} for group hunt`;
  }
  return action;
}

function resultLabel(result: string | undefined, language: Language) {
  if (!result || language === "zh") return result;
  return resultLabelEn[result] ?? result;
}

function agentStatusLabel(status: string | undefined, language: Language) {
  if (!status || language === "zh") return status;
  return statusLabelEn[status] ?? status.replace(/_/g, " ");
}

function ParamControl({ label, value, min, max, step, onChange }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const precision = Math.max(decimalPlaces(step), decimalPlaces(min));
  const [draft, setDraft] = useState(formatParamValue(value, precision));

  useEffect(() => {
    setDraft(formatParamValue(value, precision));
  }, [precision, value]);

  function commit(raw: string) {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      setDraft(formatParamValue(value, precision));
      return;
    }
    const bounded = Math.min(max, Math.max(min, parsed));
    const next = precision === 0 ? Math.round(bounded) : Number(bounded.toFixed(precision));
    onChange(next);
    setDraft(formatParamValue(next, precision));
  }

  return (
    <label className="param-control">
      <span>{label}</span>
      <input
        type="number"
        value={draft}
        min={min}
        max={max}
        step={step}
        inputMode={precision === 0 ? "numeric" : "decimal"}
        onChange={(event) => {
          const next = event.target.value;
          setDraft(next);
          const parsed = Number(next);
          if (next !== "" && Number.isFinite(parsed) && parsed >= min && parsed <= max) {
            onChange(precision === 0 ? Math.round(parsed) : parsed);
          }
        }}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.currentTarget.blur();
          }
        }}
      />
    </label>
  );
}

function decimalPlaces(value: number) {
  const text = String(value);
  if (!text.includes(".")) return 0;
  return text.split(".")[1]?.length ?? 0;
}

function formatParamValue(value: number, precision: number) {
  return precision === 0 ? String(Math.round(value)) : value.toFixed(precision);
}

function EconomyComparison({ result, language }: { result: BatchResult | null; language: Language }) {
  const rows = result?.comparison ?? [];
  const t = copy[language];
  if (!rows.length) return <EmptyChart />;
  const maxTrade = Math.max(1, ...rows.map((row) => numberValue(row.total_trade_volume_meals)));
  return (
    <div className="economy-analysis-layout">
      <div className="analysis-table-wrap">
        <table className="analysis-table">
          <thead>
            <tr>
              <th>{language === "zh" ? "情境" : "Scenario"}</th>
              <th>{t.shellBalance}</th>
              <th>{t.shellGini}</th>
              <th>{t.tradeVolume}</th>
              <th>{t.participationRate}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const tradeVolume = numberValue(row.total_trade_volume_meals);
              return (
                <tr key={String(row.scenario_id)}>
                  <th>{String(row.scenario_id)}<span className="wellbeing-scenario-name">{language === "zh" ? String(row.scenario_name ?? result?.results.find((item) => item.scenario.id === row.scenario_id)?.scenario.name ?? "") : scenarioNameEn[String(row.scenario_id)] ?? String(row.scenario_name ?? "")}</span></th>
                  <td>{numberValue(row.avg_shell_balance).toFixed(2)}</td>
                  <td>{numberValue(row.shell_gini_index).toFixed(3)}</td>
                  <td>
                    <div className="metric-bar-cell">
                      <span>{tradeVolume.toFixed(1)}</span>
                      <i style={{ width: `${Math.max(2, (tradeVolume / maxTrade) * 100)}%` }} />
                    </div>
                  </td>
                  <td>{(numberValue(row.trade_participation_rate) * 100).toFixed(0)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <TradeProfileRadar result={result} language={language} />
    </div>
  );
}

function TradeProfileRadar({ result, language }: { result: BatchResult | null; language: Language }) {
  const t = copy[language];
  const rows = [...(result?.results ?? [])].sort((a, b) => a.scenario.id.localeCompare(b.scenario.id));
  if (!rows.length) return <div className="radar-empty">{t.waiting}</div>;
  const colors: Record<string, string> = { S1: "#2c747a", S2: "#c78a2c", S3: "#7955a4", S4: "#bf5b51", S5: "#497aaf", S6: "#698640" };
  const maxTrade = Math.max(1e-9, ...rows.map((row) => numberValue(row.trade_metrics?.total_trade_volume_meals)));
  const maxRounds = Math.max(1, ...rows.map((row) => numberValue(row.trade_metrics?.trade_rounds)));
  const maxPrice = Math.max(1e-9, ...rows.map((row) => numberValue(row.trade_metrics?.avg_normalized_market_price)));
  const normalized = (value: unknown, scale = 1) => typeof value === "number" && Number.isFinite(value) ? value / scale * 100 : null;
  return (
    <div className="trade-profile-section">
      <h3 className="trade-profile-title">{t.tradeProfile}</h3>
      <div className="trade-profile-grid">
        {rows.map((row) => {
          const trade = row.trade_metrics ?? {};
          return <section className="radar-panel" key={row.scenario.id} aria-label={`${row.scenario.id} ${t.tradeProfile}`}>
            <div className="radar-panel-heading"><strong>{row.scenario.id}</strong><span>{language === "zh" ? row.scenario.name : scenarioNameEn[row.scenario.id]}</span></div>
            <RadarChart
              axes={[t.participationRate, t.selfSufficiency, t.tradeVolume, t.tradeRounds, t.marketPrice]}
              maximum={100}
              series={[{
          label: row.scenario.id,
          color: colors[row.scenario.id],
          values: [
            normalized(trade.trade_participation_rate),
            normalized(trade.food_self_sufficiency_rate),
            normalized(trade.total_trade_volume_meals, maxTrade),
            normalized(trade.trade_rounds, maxRounds),
            normalized(trade.avg_normalized_market_price, maxPrice),
          ],
              }]} />
          </section>;
        })}
      </div>
      <p className="trade-radar-note">{language === "zh" ? "参与率、自给率采用 0–100%；成交餐数、交易轮次和价格按本次各情境最大值归一化。缺失值留空。" : "Participation and self-sufficiency use 0–100%. Volume, rounds and price are normalized to the maximum across these scenarios. Missing values are left blank."}</p>
    </div>
  );
}

function RoleScenarioPanels({ result, language, events = false }: { result: BatchResult; language: Language; events?: boolean }) {
  const rows = [...result.results].sort((a, b) => a.scenario.id.localeCompare(b.scenario.id));
  const roles = rows.flatMap((row) => Object.values(row.role_metrics ?? {}));
  const maxima = ["avg_shell_balance", "avg_food_allocated", "avg_wellbeing", "avg_hunting_contribution"].map((key) => key === "avg_wellbeing" ? 100 : Math.max(1e-9, ...roles.map((role) => numberValue(role[key]))));
  return <>
    <div className="trade-profile-grid role-scenario-grid">
      {rows.map((row) => <section className="role-scenario-card" key={row.scenario.id}>
        <h3><span>{row.scenario.id}</span>{language === "zh" ? row.scenario.name : scenarioNameEn[row.scenario.id]}</h3>
        {events ? <PromotionEvents result={row} language={language} /> : <RoleComparison result={row} language={language} maxima={maxima} />}
      </section>)}
    </div>
    <p className="group-comparison-note">{events ? (language === "zh" ? "每个场景展示最近 10 条身份变动记录。" : "Shows the latest 10 role changes for each scenario.") : (language === "zh" ? "各场景雷达图使用统一刻度，数值明细见各卡片。" : "All scenario radar charts share the same scales; each card lists the actual values.")}{Number(result.parameters.replications) > 1 ? (language === "zh" ? "身份成员与变动记录展示第 1 次重复实验，分层指标为重复实验均值。" : "Membership and changes are from replication 1; role metrics are averaged across replications.") : ""}</p>
  </>;
}

function RoleComparison({ result, language, maxima }: { result: ScenarioResult | null; language: Language; maxima?: number[] }) {
  const t = copy[language];
  const roles = result?.role_metrics ?? {};
  const order = ["chief", "chieftain", "hunter"];
  if (!result || !Object.keys(roles).length) return <div className="analysis-empty">{language === "zh" ? "暂无身份分层数据。" : "No role breakdown data available."}</div>;
  return (
    <div className="role-analysis-layout">
      <div className="radar-panel">
        <div className="radar-panel-heading">
          <strong>{t.roleComparison}</strong>
          <span>{result.scenario.id}</span>
        </div>
        <RadarChart
          axes={[t.roleShells, t.roleFood, t.roleWellbeing, t.huntingContribution]}
          maximum={maxima}
          series={order.map((role) => {
            const metric = roles[role] ?? {};
            return {
              label: role === "chief" ? t.chief : role === "chieftain" ? t.chieftain : t.hunter,
              color: role === "chief" ? "var(--gold)" : role === "chieftain" ? "var(--violet)" : "var(--teal)",
              values: [
                numberValue(metric.avg_shell_balance),
                numberValue(metric.avg_food_allocated),
                numberValue(metric.avg_wellbeing),
                numberValue(metric.avg_hunting_contribution),
              ],
            };
          })}
        />
      </div>
      <div className="role-analysis-list">
        <div className="role-analysis-meta">
          <span>{t.currentChief}: A{result.hierarchy?.chief_id ?? "-"}</span>
          <span>{t.quota}: {result.hierarchy?.chieftain_ids?.length ?? 0} / {result.hierarchy?.hunter_assignments ? Object.values(result.hierarchy.hunter_assignments).reduce((total, ids) => total + ids.length, 0) : 0}</span>
        </div>
        {order.map((role) => {
          const metric = roles[role] ?? {};
          const label = role === "chief" ? t.chief : role === "chieftain" ? t.chieftain : t.hunter;
          return (
            <div className={`role-analysis-row role-${role}`} key={role}>
              <div className="role-analysis-title"><strong>{label}</strong><span>{numberValue(metric.population).toFixed(0)} {t.populationCount}</span></div>
              <div><span>{t.roleShells}</span><strong>{numberValue(metric.avg_shell_balance).toFixed(2)}</strong></div>
              <div><span>{t.roleFood}</span><strong>{numberValue(metric.avg_food_allocated).toFixed(2)}</strong></div>
              <div><span>{t.roleWellbeing}</span><strong>{numberValue(metric.avg_wellbeing).toFixed(1)}</strong></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type RadarSeries = { label: string; color: string; values: Array<number | null> };

function RadarChart({ axes, series, maximum }: { axes: string[]; series: RadarSeries[]; maximum?: number | number[] }) {
  const size = 310;
  const center = size / 2;
  const radius = 98;
  const angleStep = (Math.PI * 2) / axes.length;
  const pointsAt = (ratio: number, index: number) => {
    const angle = -Math.PI / 2 + index * angleStep;
    return { x: center + Math.cos(angle) * radius * ratio, y: center + Math.sin(angle) * radius * ratio };
  };
  const axisPoints = axes.map((_, index) => pointsAt(1, index));
  const maxima = axes.map((_, index) => (Array.isArray(maximum) ? maximum[index] : maximum) ?? Math.max(1, ...series.map((entry) => numberValue(entry.values[index]))));
  const polygonPoints = (values: Array<number | null>) => values.map((value, index) => {
    const point = pointsAt(Math.max(0, Math.min(1, numberValue(value) / maxima[index])), index);
    return `${point.x},${point.y}`;
  }).join(" ");
  return (
    <div className="radar-chart-shell">
      <svg viewBox={`0 0 ${size} ${size}`} className="radar-chart" role="img" aria-label={axes.join(", ")}>
        {[0.25, 0.5, 0.75, 1].map((ratio) => (
          <polygon key={ratio} points={axisPoints.map((_, index) => {
            const point = pointsAt(ratio, index);
            return `${point.x},${point.y}`;
          }).join(" ")} className="radar-grid" />
        ))}
        {axisPoints.map((point, index) => (
          <line key={axes[index]} x1={center} y1={center} x2={point.x} y2={point.y} className="radar-axis" />
        ))}
        {series.map((entry) => (
          <g key={entry.label}>
            {entry.values.every((value) => value !== null) ? <polygon points={polygonPoints(entry.values)} fill={entry.color} fillOpacity={series.length > 3 ? "0.04" : "0.16"} stroke={entry.color} strokeWidth="2" className="radar-series"><title>{entry.label}</title></polygon> : entry.values.map((value, index) => {
              const nextIndex = (index + 1) % axes.length;
              const nextValue = entry.values[nextIndex];
              if (value === null || nextValue == null) return null;
              const start = pointsAt(Math.max(0, Math.min(1, value / maxima[index])), index);
              const end = pointsAt(Math.max(0, Math.min(1, nextValue / maxima[nextIndex])), nextIndex);
              return <line key={`edge-${index}`} x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke={entry.color} strokeWidth="2" />;
            })}
            {entry.values.map((value, index) => {
              if (value === null) return null;
              const point = pointsAt(Math.max(0, Math.min(1, numberValue(value) / maxima[index])), index);
              return <circle key={`${entry.label}-${index}`} cx={point.x} cy={point.y} r="3" fill={entry.color}><title>{`${entry.label} · ${axes[index]}: ${value.toFixed(1)}`}</title></circle>;
            })}
          </g>
        ))}
        {axes.map((label, index) => {
          const point = pointsAt(1.2, index);
          const anchor = point.x < center - 5 ? "end" : point.x > center + 5 ? "start" : "middle";
          return <text key={label} x={point.x} y={point.y} textAnchor={anchor} dominantBaseline="middle" className="radar-label">{label}</text>;
        })}
      </svg>
      <div className="radar-legend">
        {series.map((entry) => <span key={entry.label}><i style={{ background: entry.color }} />{entry.label}</span>)}
      </div>
    </div>
  );
}

function PromotionEvents({ result, language }: { result: ScenarioResult | null; language: Language }) {
  const t = copy[language];
  const roleName = (code: unknown, label: unknown) => {
    const names: Record<string, string> = {
      chief: t.chief, chieftain: t.chieftain, hunter: t.hunter,
      首领: t.chief, 酋长: t.chieftain, 猎人: t.hunter,
    };
    return names[String(code ?? "").trim().toLowerCase()]
      ?? names[String(label ?? "").trim().toLowerCase()]
      ?? String(label ?? code ?? "—");
  };
  const events = (result?.promotion_events ?? []).slice(-10).reverse();
  if (!result || !events.length) {
    return <div className="no-events">{t.noPromotion}</div>;
  }
  return (
    <div className="promotion-list">
      {events.map((event, index) => (
        <div className="promotion-row" key={`${String(event.tick)}-${String(event.agent_id)}-${index}`}>
          <span className="promotion-tick">T{String(event.tick)}</span>
          <strong>A{String(event.agent_id)}</strong>
          <span>{roleName(event.old_role, event.old_role_label)} → {roleName(event.new_role, event.new_role_label)}</span>
          <span className="promotion-shells">{t.eventShells} {numberValue(event.shell_balance).toFixed(1)}</span>
        </div>
      ))}
    </div>
  );
}

function hasAnalysisWindow(parameters: Parameters | undefined): boolean {
  if (!parameters || parameters.ticks === undefined || parameters.burn_in_ticks === undefined) return true;
  return Number(parameters.ticks) > Number(parameters.burn_in_ticks);
}

function NoAnalysisData({ language }: { language: Language }) {
  return <div className="analysis-empty" role="status">{language === "zh" ? "热身期后没有可分析的轮次。请减少热身期或增加实验轮数后重新运行。" : "No ticks remain after warm-up. Reduce warm-up or increase ticks and rerun."}</div>;
}

function WellbeingAnalysis({ result, language }: { result: BatchResult | null; language: Language }) {
  const rows = result?.results ?? [];
  if (!rows.length) return <EmptyChart />;
  const zh = language === "zh";
  const valid = hasAnalysisWindow(result?.parameters);
  const format = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value.toFixed(1) : "—";
  const series = [
    { key: "avg_wellbeing" as const, label: zh ? "综合幸福感" : "Composite wellbeing", color: "#2c747a" },
    { key: "avg_objective_wellbeing" as const, label: zh ? "自身幸福度" : "Living-condition wellbeing", color: "#cc8b2e" },
    { key: "avg_peer_perceived_wellbeing" as const, label: zh ? "他人评价幸福度" : "Peer-perceived wellbeing", color: "#7955a4" },
  ];
  return <div className="wellbeing-analysis">
    <p className="wellbeing-analysis-note">{zh ? "表格汇总各情境热身期后的平均分；下方趋势图同时比较所有已运行情境，包含热身期。数据缺失时显示“—”。" : "The table shows post-warm-up averages for each scenario. The chart compares all available scenarios, including warm-up. Missing values are shown as dashes."}</p>
    {!valid && <NoAnalysisData language={language} />}
    <div className="analysis-table-wrap"><table className="analysis-table">
      <thead><tr><th>{zh ? "情境" : "Scenario"}</th>{series.map((item) => <th key={item.key}>{item.label}</th>)}</tr></thead>
      <tbody>{rows.map((row) => <tr key={row.scenario.id}><th>{row.scenario.id}<span className="wellbeing-scenario-name">{zh ? row.scenario.name : scenarioNameEn[row.scenario.id] ?? row.scenario.name}</span></th>{series.map((item) => <td key={item.key}>{valid ? format(row.society_metrics[item.key]) : "—"}</td>)}</tr>)}</tbody>
    </table></div>
    <WellbeingScenarioTrend rows={rows} warmup={numberValue(result?.parameters.burn_in_ticks)} language={language} />
  </div>;
}

function WellbeingScenarioTrend({ rows, warmup, language, fixedMetric }: { rows: ScenarioResult[]; warmup: number; language: Language; fixedMetric?: "avg_wellbeing" | "minimum_survival_rate" }) {
  const [selectedMetric, setMetric] = useState<"avg_wellbeing" | "avg_objective_wellbeing" | "avg_peer_perceived_wellbeing" | "minimum_survival_rate">("avg_wellbeing");
  const metric = fixedMetric ?? selectedMetric;
  const zh = language === "zh";
  const metrics = fixedMetric ? [
    { key: "avg_wellbeing" as const, label: zh ? "平均幸福" : "Average wellbeing" },
    { key: "minimum_survival_rate" as const, label: zh ? "最低保障率（%）" : "Survival floor (%)" },
  ] : [
    { key: "avg_wellbeing" as const, label: zh ? "综合幸福感" : "Composite wellbeing" },
    { key: "avg_objective_wellbeing" as const, label: zh ? "自身幸福度" : "Living-condition wellbeing" },
    { key: "avg_peer_perceived_wellbeing" as const, label: zh ? "他人评价幸福度" : "Peer-perceived wellbeing" },
  ];
  const colors: Record<string, string> = { S1: "#2c747a", S2: "#c78a2c", S3: "#7955a4", S4: "#bf5b51", S5: "#497aaf", S6: "#698640" };
  const scenarios = [...rows].sort((a, b) => a.scenario.id.localeCompare(b.scenario.id));
  const dashFor = (id: string) => Number(id.slice(1)) > 3 ? "7 3" : undefined;
  const available = (point: TimePoint) => typeof point[metric] === "number" && Number.isFinite(point[metric]);
  const lastTick = Math.max(1, ...scenarios.map((row) => row.time_series[row.time_series.length - 1]?.tick ?? 0));
  const toX = (tick: number) => 50 + tick / lastTick * 790;
  const toY = (value: number) => 265 - value * 2.2;
  const plottedValue = (point: TimePoint) => (point[metric] as number) * (metric === "minimum_survival_rate" ? 100 : 1);
  const pathFor = (points: TimePoint[]) => {
    let open = false;
    return points.map((point) => {
      if (!available(point)) { open = false; return ""; }
      const command = open ? "L" : "M";
      open = true;
      return `${command}${toX(point.tick)},${toY(plottedValue(point))}`;
    }).join(" ");
  };
  const hasPoints = scenarios.some((row) => row.time_series.some(available));
  return <div className="wellbeing-trend">
    <div className="wellbeing-trend-header">
      <strong>{fixedMetric ? metrics.find((item) => item.key === metric)?.label : (zh ? "六情境幸福感趋势对比" : "Wellbeing trends across scenarios")}</strong>
      {!fixedMetric && <div className="tabs" aria-label={zh ? "幸福感指标" : "Wellbeing metric"}>{metrics.map((item) => <button key={item.key} className={metric === item.key ? "tab active" : "tab"} aria-pressed={metric === item.key} onClick={() => setMetric(item.key)}>{item.label}</button>)}</div>}
    </div>
    <div className="radar-legend wellbeing-scenario-legend">{scenarios.map((row) => <span key={row.scenario.id}><svg viewBox="0 0 32 10" aria-hidden="true"><line x1="1" x2="31" y1="5" y2="5" stroke={colors[row.scenario.id]} strokeWidth="2.3" strokeDasharray={dashFor(row.scenario.id)} /></svg>{row.scenario.id}{!row.time_series.some(available) ? (zh ? "（暂无数据）" : " (no data)") : ""}</span>)}</div>
    {hasPoints ? <svg viewBox="0 0 900 310" className="chart wellbeing-scenario-chart" role="img" aria-label={`${metrics.find((item) => item.key === metric)?.label}: ${scenarios.map((row) => row.scenario.id).join(", ")}`}>
      {warmup > 0 && <g><rect x="50" y="45" width={Math.min(warmup, lastTick) / lastTick * 790} height="220" fill="#f4efdf" /><text x="58" y="30" className="tick-label">{zh ? "浅色区域为热身期" : "Shaded area: warm-up"}</text></g>}
      {[0, 25, 50, 75, 100].map((value) => <g key={value}><line x1="50" x2="840" y1={toY(value)} y2={toY(value)} stroke="#e3eae6" /><text x="40" y={toY(value) + 4} textAnchor="end" className="tick-label">{value}</text></g>)}
      {Array.from(new Set([0, Math.round(lastTick / 4), Math.round(lastTick / 2), Math.round(lastTick * 3 / 4), lastTick])).map((tick) => <text key={tick} x={toX(tick)} y="286" textAnchor="middle" className="tick-label">{tick}</text>)}
      <text x="880" y="286" textAnchor="end" className="tick-label">{zh ? "轮次" : "Tick"}</text>
      {scenarios.map((row) => {
        const points = row.time_series.filter(available);
        const last = points[points.length - 1];
        return <g key={row.scenario.id}>
          <path d={pathFor(row.time_series)} fill="none" stroke={colors[row.scenario.id]} strokeWidth="2.3" strokeDasharray={dashFor(row.scenario.id)} strokeLinejoin="round"><title>{row.scenario.id} · {row.scenario.name}</title></path>
          {last && <circle cx={toX(last.tick)} cy={toY(plottedValue(last))} r="3.5" fill={colors[row.scenario.id]}><title>{`${row.scenario.id} · T${last.tick}: ${plottedValue(last).toFixed(1)}${metric === "minimum_survival_rate" ? "%" : ""}`}</title></circle>}
        </g>;
      })}
    </svg> : <div className="analysis-empty">{zh ? "该指标暂无逐轮数据；缺失评价不会按零分绘制。" : "No per-round values for this metric. Missing ratings are not plotted as zero."}</div>}
    <div className="radar-legend line-style-legend" aria-label={zh ? "线型说明" : "Line styles"}>
      <strong>{zh ? "线型说明" : "Line styles"}</strong>
      <span><svg viewBox="0 0 32 10" aria-hidden="true"><line x1="1" x2="31" y1="5" y2="5" stroke="currentColor" strokeWidth="2.3" /></svg>{zh ? "实线＝匮乏情境（S1–S3）" : "Solid = scarcity (S1–S3)"}</span>
      <span><svg viewBox="0 0 32 10" aria-hidden="true"><line x1="1" x2="31" y1="5" y2="5" stroke="currentColor" strokeWidth="2.3" strokeDasharray="7 3" /></svg>{zh ? "虚线＝丰裕情境（S4–S6）" : "Dashed = abundance (S4–S6)"}</span>
    </div>
  </div>;
}

function ComparisonBars({ result, language }: { result: BatchResult | null; language: Language }) {
  const rows = result?.comparison ?? [];
  if (!rows.length) return <EmptyChart />;
  if (!hasAnalysisWindow(result?.parameters)) return <NoAnalysisData language={language} />;
  const maxFood = Math.max(0, ...rows.map((row) => numberValue(row.avg_food_allocated)));
  const roughStep = (maxFood || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const foodMaximum = Math.ceil(roughStep / magnitude) * magnitude * 4;
  const metrics = [
    { key: "avg_wellbeing", title: language === "zh" ? "平均幸福（分）" : "Average wellbeing (score)", maximum: 100, color: "wellbeing", digits: 1 },
    { key: "avg_food_allocated", title: language === "zh" ? "人均分得肉量（食物单位／轮）" : "Allocated food (units/agent/tick)", maximum: foodMaximum, color: "food", digits: 2 },
  ];
  const band = 360 / rows.length;
  const barWidth = Math.min(32, band * 0.55);
  return <div className="scenario-bar-grid">
    {metrics.map((metric) => <section className="scenario-bar-panel" key={metric.key}>
      <h3>{metric.title}</h3>
      <svg viewBox="0 0 420 260" className="chart scenario-bar-chart" role="img" aria-label={metric.title}>
        {[0, 1, 2, 3, 4].map((step) => {
          const value = metric.maximum * step / 4;
          const y = 225 - step * 45;
          return <g key={step}><line x1="44" x2="405" y1={y} y2={y} stroke="#e3eae6" /><text x="37" y={y + 4} textAnchor="end" className="tick-label">{value.toLocaleString(language === "zh" ? "zh-CN" : "en", { maximumSignificantDigits: 3 })}</text></g>;
        })}
        {rows.map((row, index) => {
          const raw = row[metric.key];
          const valid = typeof raw === "number" && Number.isFinite(raw);
          const height = valid ? raw / metric.maximum * 180 : 0;
          const cx = 44 + (index + 0.5) * band;
          return <g key={String(row.scenario_id)}>
            {valid && <rect x={cx - barWidth / 2} y={225 - height} width={barWidth} height={height} rx="3" className={`bar ${metric.color}`}><title>{`${row.scenario_id} · ${metric.title}: ${raw.toFixed(metric.digits)}`}</title></rect>}
            <text x={cx} y={217 - height} textAnchor="middle" className={`bar-value ${metric.color}-text`}>{valid ? raw.toFixed(metric.digits) : "—"}</text>
            <text x={cx} y="247" textAnchor="middle" className="tick-label">{row.scenario_id}</text>
          </g>;
        })}
      </svg>
    </section>)}
  </div>;
}

function MoralBars({ result, metric, language }: { result: BatchResult | null; metric: string; language: Language }) {
  const rows = result?.results ?? [];
  if (!rows.length) return <EmptyChart />;
  if (!hasAnalysisWindow(result?.parameters)) return <NoAnalysisData language={language} />;
  const width = Math.max(540, rows.length * 144 + 40);
  const height = 260;
  const values = rows.flatMap((scenario) => moralOrder.map((moral) => numberValue(scenario.moral_type_metrics[moral]?.[metric])));
  const maxValue = Math.max(metric === "avg_wellbeing" ? 100 : 1, ...values);
  const scenarioBand = (width - 40) / rows.length;
  const slotWidth = Math.min(30, scenarioBand / 5);
  const barWidth = 20;
  return (
    <div>
    <div className="radar-legend">{moralOrder.map((moral) => <span key={moral}><i style={{ background: moralColors[moral] }} />{moralLabel(rows[0].moral_type_metrics[moral]?.label, moral, language)}</span>)}</div>
    <div className="bar-chart-scroll">
    <svg viewBox={`0 0 ${width} ${height}`} className="chart labeled-moral-chart" style={{ minWidth: width }} role="img" aria-label={metric === "avg_wellbeing" ? copy[language].moralWellbeing : copy[language].moralFood}>
      <line x1="24" y1="210" x2={width - 10} y2="210" className="axis" />
      {rows.map((scenario, sIndex) => (
        <g key={scenario.scenario.id}>
          {moralOrder.map((moral, mIndex) => {
            const value = numberValue(scenario.moral_type_metrics[moral]?.[metric]);
            const h = (value / maxValue) * 164;
            const x = 20 + sIndex * scenarioBand + (scenarioBand - slotWidth * 4) / 2 + mIndex * slotWidth;
            const raw = scenario.moral_type_metrics[moral]?.[metric];
            return <g key={moral}>
              <rect x={x} y={210 - h} width={barWidth} height={h} rx="3" fill={moralColors[moral]} />
              <text x={x + barWidth / 2} y={202 - h} textAnchor="middle" className="bar-value">{typeof raw === "number" && Number.isFinite(raw) ? raw.toFixed(metric === "avg_wellbeing" ? 1 : 2) : "—"}</text>
            </g>;
          })}
          <text x={20 + (sIndex + 0.5) * scenarioBand} y="234" textAnchor="middle" className="tick-label">{scenario.scenario.id}</text>
        </g>
      ))}
    </svg>
    </div>
    </div>
  );
}

function MoralHeatmap({ result, language }: { result: BatchResult | null; language: Language }) {
  const rows = result?.results ?? [];
  if (!rows.length) return <EmptyChart />;
  return (
    <div className="heatmap">
      <div />
      {moralOrder.map((moral) => <span key={moral}>{moralLabel(rows[0].moral_type_metrics[moral]?.label, moral, language)}</span>)}
      {rows.map((scenario) => (
        <Fragment key={scenario.scenario.id}>
          <strong key={`${scenario.scenario.id}-label`}>{scenario.scenario.id}</strong>
          {moralOrder.map((moral) => {
            const latest = scenario.time_series[scenario.time_series.length - 1];
            const value = numberValue(latest?.by_moral_type[moral]?.moral_fit);
            return (
              <div
                key={`${scenario.scenario.id}-${moral}`}
                className="heat-cell"
                style={{ background: heatColor(value) }}
              >
                {value.toFixed(2)}
              </div>
            );
          })}
        </Fragment>
      ))}
    </div>
  );
}

function heatColor(value: number) {
  const v = Math.max(0, Math.min(0.7, value)) / 0.7;
  const r = Math.round(232 - 74 * v);
  const g = Math.round(238 - 82 * v);
  const b = Math.round(232 - 74 * v);
  return `rgb(${r}, ${g}, ${b})`;
}

function GroupNetwork({ result, language, sizeScale }: { result: ScenarioResult | null; language: Language; sizeScale?: number }) {
  const [chosenTick, setChosenTick] = useState<number | null>(null);
  const [chosenGroup, setChosenGroup] = useState<string | null>(null);
  const zh = language === "zh";
  const records = result?.group_records ?? [];
  if (!result) return <div className="analysis-empty">{language === "zh" ? "暂无场景数据。" : "No scenario data."}</div>;
  if (!records.length) return <div className="analysis-empty" role="status">{result.scenario.mode === "group" ? (language === "zh" ? "当前抱团场景暂无分组记录。" : "No group records are available for this scenario.") : (language === "zh" ? `当前 ${result.scenario.id} 场景不包含抱团分组，请选择 S2 或 S5 查看。` : `${result.scenario.id} does not use hunting groups. Select S2 or S5 to view groups.`)}</div>;
  const ticks = [...new Set(records.map((record) => numberValue(record.tick)))].sort((a, b) => a - b);
  const tick = chosenTick !== null && ticks.includes(chosenTick) ? chosenTick : ticks[ticks.length - 1];
  const groups = records.filter((record) => numberValue(record.tick) === tick).sort((a, b) => numberValue(a.group_id) - numberValue(b.group_id));
  const maxSize = sizeScale ?? Math.max(1, ...records.map((record) => numberValue(record.size)));
  const population = groups.reduce((sum, record) => sum + numberValue(record.size), 0);
  const food = groups.reduce((sum, record) => sum + numberValue(record.group_total_food), 0);
  const selected = groups.find((record) => String(record.group_id) === chosenGroup) ?? groups[0];
  const format = (value: unknown, digits = 2) => typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "—";
  const percent = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? `${(value * 100).toFixed(0)}%` : "—";
  const width = 520;
  const columns = groups.length > 9 ? 4 : 3;
  const height = Math.ceil(groups.length / columns) * 118 + 12;
  return <div className="group-detail">
    <div className="group-toolbar">
      <label>{zh ? "查看轮次" : "Recorded tick"}<select value={tick} onChange={(event) => setChosenTick(Number(event.target.value))}>{ticks.map((value) => <option key={value} value={value}>T{value}</option>)}</select></label>
      <span>{zh ? `保留 T${ticks[0]}–T${ticks[ticks.length - 1]}，共 ${ticks.length} 个轮次` : `${ticks.length} retained ticks: T${ticks[0]}–T${ticks[ticks.length - 1]}`}</span>
    </div>
    <div className="group-stat-grid">
      {[[zh ? "群体数量" : "Groups", groups.length], [zh ? "参与人数" : "Members", population], [zh ? "平均群体人数" : "Mean group size", (population / groups.length).toFixed(1)], [zh ? "记录食物总量" : "Recorded food", food.toFixed(2)]].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}
    </div>
    <p className="group-visual-note">{zh ? "每个圆代表一个群体：面积表示人数（两场景统一尺度），颜色表示主导道德类型，外环填充表示稳定性。点击群体查看明细。统计基于所选轮次已保留的记录，较早轮次的记录可能不完整。" : "Each circle is a group: area shows size on a shared scale, color shows the dominant moral type, and the outer arc shows stability. Select a group for details. Statistics use retained records; earlier ticks may be incomplete."}</p>
    <svg viewBox={`0 0 ${width} ${height}`} className="group-bubble-chart" role="group" aria-label={zh ? `${result.scenario.id} 第 ${tick} 轮群体分布` : `${result.scenario.id} group distribution at T${tick}`}>
      {groups.map((record, index) => {
        const cx = (index % columns + 0.5) * width / columns;
        const cy = Math.floor(index / columns) * 118 + 56;
        const radius = 35 * Math.sqrt(Math.max(0, numberValue(record.size)) / maxSize);
        const ringRadius = radius + 5;
        const circumference = 2 * Math.PI * ringRadius;
        const stability = Math.max(0, Math.min(1, numberValue(record.group_stability)));
        const color = moralColors[String(record.dominant_moral_type)] ?? "#83908b";
        const select = () => setChosenGroup(String(record.group_id));
        return <g key={String(record.group_id)} className="group-bubble" role="button" tabIndex={0} aria-pressed={selected === record} aria-label={`G${record.group_id} · ${record.size} ${zh ? "人" : "members"}`} onClick={select} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(); } }}>
          <title>{`G${record.group_id} · ${record.size} ${zh ? "人" : "members"} · ${zh ? "稳定性" : "Stability"} ${percent(record.group_stability)}`}</title>
          <circle className="group-selection" cx={cx} cy={cy} r={ringRadius + 6} fill="none" stroke={selected === record ? "#2c747a" : "transparent"} strokeWidth="1.5" />
          <circle cx={cx} cy={cy} r={ringRadius} fill="none" stroke="#e0e7df" strokeWidth="3" />
          <circle cx={cx} cy={cy} r={ringRadius} fill="none" stroke={color} strokeWidth="3" strokeDasharray={`${circumference * stability} ${circumference}`} transform={`rotate(-90 ${cx} ${cy})`} />
          <circle cx={cx} cy={cy} r={radius} fill={color} opacity="0.9" />
          <text x={cx} y={cy - 3} textAnchor="middle" className="group-bubble-id">G{record.group_id}</text>
          <text x={cx} y={cy + 14} textAnchor="middle" className="group-bubble-size">{record.size} {zh ? "人" : "members"}</text>
        </g>;
      })}
    </svg>
    <div className="radar-legend group-moral-legend">{moralOrder.map((moral) => <span key={moral}><i style={{ background: moralColors[moral] }} />{moralLabel(result.moral_type_metrics[moral]?.label, moral, language)}</span>)}</div>
    {selected && <div className="group-selected-detail">
      <strong>{zh ? "所选群体" : "Selected group"} G{selected.group_id} · {moralLabel(result.moral_type_metrics[String(selected.dominant_moral_type)]?.label, String(selected.dominant_moral_type), language)}</strong>
      <dl>{[[zh ? "食物总量" : "Food", format(selected.group_total_food)], [zh ? "人均食物" : "Food per member", numberValue(selected.size) > 0 ? format(numberValue(selected.group_total_food) / numberValue(selected.size)) : "—"], [zh ? "稳定性" : "Stability", percent(selected.group_stability)], [zh ? "协作水平" : "Coordination", format(selected.group_coordination)], [zh ? "收益基尼" : "Food Gini", format(selected.group_gini_index, 3)], [zh ? "共享规范" : "Sharing norm", format(selected.share_norm)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>}
    <div className="analysis-table-wrap group-record-table"><table className="analysis-table">
      <thead><tr>{[zh ? "群体" : "Group", zh ? "人数" : "Size", zh ? "食物" : "Food", zh ? "稳定性" : "Stability", zh ? "收益基尼" : "Gini"].map((label) => <th key={label}>{label}</th>)}</tr></thead>
      <tbody>{groups.map((record) => <tr key={String(record.group_id)}><th><button className="group-record-button" aria-pressed={selected === record} onClick={() => setChosenGroup(String(record.group_id))}>G{record.group_id}</button></th><td>{record.size}</td><td>{format(record.group_total_food)}</td><td>{percent(record.group_stability)}</td><td>{format(record.group_gini_index, 3)}</td></tr>)}</tbody>
    </table></div>
  </div>;
}

function SystemLog({ result, language }: { result: ScenarioResult | null; language: Language }) {
  const t = copy[language];
  const logs = result ? [...(result.system_logs ?? []), ...(result.agent_logs ?? [])].sort((a, b) => {
    if (a.tick !== b.tick) return a.tick - b.tick;
    if ((a.sequence ?? 0) !== (b.sequence ?? 0)) return (a.sequence ?? 0) - (b.sequence ?? 0);
    return (a.agent_id ?? -1) - (b.agent_id ?? -1);
  }) : [];
  if (!result) return <EmptyChart />;
  if (!logs.length) return <EmptyChart />;
  return (
    <div className="log-list">
      {logs.map((log, index) => (
        <div className={logRowClass(log)} key={`${log.tick}-${log.agent_id ?? "system"}-${index}`}>
          <div className="log-stamp">
            <strong>T{log.tick}</strong>
            <span>{log.agent_id === undefined ? "SYS" : `A${log.agent_id}`}</span>
          </div>
          <time className="log-time" dateTime={log.received_at}>
            {formatLogTime(log.received_at)}
          </time>
          <div className="log-body">
            <div className="log-line">{log.message}</div>
            {shouldRenderAgentFields(log) && (
              <div className="log-fields">
                <span>{moralLabel(log.moral_label, log.moral_label ?? "", language)}</span>
                <span>{actionLabel(log.action, language)}</span>
                <span>{t.meat} {formatLogNumber(log.allocated_food)}/{formatLogNumber(log.effective_need)}</span>
                <span>{t.fatigue} {formatLogNumber(log.fatigue_after)}</span>
                <span>{t.logWellbeing} {formatLogNumber(log.wellbeing_after)}</span>
                {log.decision_source && log.decision_source !== "rule" && (
                  <span>{t.decision} {log.decision_source}{log.decision_reason ? ` · ${log.decision_reason}` : ""}</span>
                )}
                <span>{agentStatusLabel(log.status_after, language)}</span>
                <span>{resultLabel(log.result, language)}</span>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function shouldRenderAgentFields(log: LogEntry) {
  return Boolean(
    log.moral_label
    || log.action
    || log.result
    || log.decision_source
    || log.allocated_food !== undefined
    || log.effective_need !== undefined
    || log.fatigue_after !== undefined
    || log.status_after !== undefined
    || log.wellbeing_after !== undefined
  );
}

function logRowClass(log: LogEntry) {
  const classes = ["log-row"];
  if (log.agent_id === undefined) classes.push("system");
  if (log.level === "error") classes.push("error");
  return classes.join(" ");
}

function formatLogNumber(value: number | undefined) {
  if (value === undefined) return "-";
  return value.toFixed(2);
}

function formatLogTime(value: string | undefined) {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  const pad = (part: number) => String(part).padStart(2, "0");
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
  ].join("-") + " " + [
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join(":");
}

function EmptyChart() {
  return (
    <div className="empty-chart">
      <div className="empty-mark" />
    </div>
  );
}

export default App;
