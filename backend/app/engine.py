"""Narrow integration boundary; the actual resolver belongs to Member 2."""
from typing import Protocol
from .models import Dataset, Observations, EngineResult, EngineState

class Resolver(Protocol):
    def __call__(self, dataset: Dataset, observations: Observations,
                 answered_question_ids: tuple[str, ...]) -> EngineResult: ...

def unavailable_resolver(dataset: Dataset, observations: Observations,
                         answered_question_ids: tuple[str, ...]) -> EngineResult:
    return EngineResult(state=EngineState.INSUFFICIENT,
                        warnings=["Resolution engine not integrated; no location recommendation."])
