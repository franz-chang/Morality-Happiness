import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from morality_happiness import checkpoint
from morality_happiness.config import SimulationParameters
from morality_happiness.simulation import Simulation, ModelUnavailable


class CheckpointTest(unittest.TestCase):
    def test_pause_and_resume_matches_uninterrupted_run(self):
        params = SimulationParameters(population_size=8, ticks=3, replications=2, burn_in_ticks=0)
        original = Simulation._run_tick
        events = []
        def fail_second_tick(sim, tick):
            if tick == 2:
                raise ModelUnavailable("unavailable")
            return original(sim, tick)
        with tempfile.TemporaryDirectory() as folder, patch.object(checkpoint, "PATH", Path(folder) / "state"), patch.object(Simulation, "_run_tick", fail_second_tick):
            with self.assertRaises(ModelUnavailable):
                checkpoint.run(["S3", "S6"], params, events.append, lambda: False)
            self.assertEqual(checkpoint.load()["tick"], 1)
            with patch.object(Simulation, "_run_tick", original):
                checkpoint.run([], params, events.append, lambda: False, resume=True)
                resumed = events[-1]["result"]
                direct_events = []
                checkpoint.run(["S3", "S6"], params, direct_events.append, lambda: False)
            self.assertEqual(resumed["comparison"], direct_events[-1]["result"]["comparison"])
