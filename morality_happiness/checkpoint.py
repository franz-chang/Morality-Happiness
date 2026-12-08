"""Local, atomic round checkpoints for a single experiment."""
from __future__ import annotations

import os
import pickle
import tempfile
from pathlib import Path
from typing import Any, Callable

from .config import SCENARIOS, SimulationParameters
from .llm import provider_status
from .simulation import Simulation, _aggregate_replicate_results, _comparison, _hypothesis_checks

PATH = Path(__file__).resolve().parents[1] / "outputs" / "experiment.checkpoint"


def save(state: dict[str, Any]) -> None:
    PATH.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".checkpoint-", dir=PATH.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            pickle.dump(state, stream, protocol=pickle.HIGHEST_PROTOCOL)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, PATH)
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def load() -> dict[str, Any]:
    # Only this application's local checkpoint may be loaded; pickle is not a portable import format.
    with PATH.open("rb") as stream:
        state = pickle.load(stream)
    if not isinstance(state, dict) or state.get("version") != 1:
        raise ValueError("不支持的检查点格式")
    return state


def metadata(state: dict[str, Any]) -> dict[str, Any]:
    return {key: state[key] for key in ("ids", "parameters", "replication", "scenario_index", "tick", "status")}


def run(ids: list[str], params: SimulationParameters, emit: Callable[[dict[str, Any]], None], stop: Callable[[], bool], resume: bool = False) -> None:
    if resume:
        state = load()
        if state["status"] == "complete":
            raise ValueError("该实验已经完成")
        ids = state["ids"]
        params = SimulationParameters.from_dict(state["parameters"])
    else:
        state = {"version": 1, "ids": ids, "parameters": params.to_dict(), "replication": 0, "scenario_index": 0, "tick": 0, "simulation": None, "results": {sid: [] for sid in ids}, "status": "running"}
        save(state)
    emit({"type": "batch_start", "parameters": params.to_dict(), "scenarios": [SCENARIOS[s].to_dict() for s in ids], "model_status": provider_status(params.llm_provider).to_dict(), "resumed": resume})
    try:
        while state["replication"] < params.replications:
            rep, index = state["replication"], state["scenario_index"]
            sid = ids[index]
            rep_params = SimulationParameters.from_dict(params.to_dict())
            rep_params.replications = 1
            rep_params.seed = params.seed + rep * 100_003
            def forward(event: dict[str, Any]) -> None:
                emit({**event, "replication": rep + 1})
            emit({"type": "scenario_start", "scenario": SCENARIOS[sid].to_dict(), "replication": rep + 1})
            snapshot = state["simulation"]
            sim = Simulation(sid, rep_params, event_callback=forward, stop_checker=stop, collect_agent_logs=params.replications == 1)
            if snapshot is not None:
                sim.__dict__.update(snapshot)
                sim.event_callback, sim.stop_checker = forward, stop
                sim.model_status = provider_status(params.llm_provider).to_dict()
                if params.llm_provider != "rule":
                    sim._activate_llm_decision_driver()
            sim.pause_on_model_failure = True
            for tick in range(state["tick"] + 1, params.ticks + 1):
                sim._raise_if_stopped()
                sim._run_tick(tick)
                state["tick"] = tick
                state["simulation"] = {k: v for k, v in sim.__dict__.items() if k not in {"event_callback", "stop_checker", "llm_provider", "llm_config"}}
                save(state)
                forward({"type": "progress", "scenario_id": sid, "tick": tick})
            scenario_result = sim._result()
            scenario_result["replication"] = rep + 1
            scenario_result["seed"] = rep_params.seed
            state["results"][sid].append(scenario_result)
            if params.replications == 1:
                emit({"type": "scenario_result", "result": scenario_result})
            state["scenario_index"] += 1
            if state["scenario_index"] == len(ids):
                state["scenario_index"] = 0
                state["replication"] += 1
            state["tick"], state["simulation"] = 0, None
            save(state)
        results = [(_aggregate_replicate_results(sid, state["results"][sid], params) if params.replications > 1 else state["results"][sid][0]) for sid in ids]
        comparison = _comparison(results)
        result = {"parameters": params.to_dict(), "scenarios": [SCENARIOS[s].to_dict() for s in ids], "results": results, "comparison": comparison, "model_status": provider_status(params.llm_provider).to_dict(), "replication_count": params.replications, "hypothesis_checks": _hypothesis_checks(comparison)}
        state["status"] = "complete"
        save(state)
        emit({"type": "complete", "result": result})
    except Exception:
        state = load()
        state["status"] = "paused"
        save(state)
        raise
