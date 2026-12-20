"""Deterministic, synthetic-only candidate ranking and clarification."""

from difflib import SequenceMatcher
import math
import re
import unicodedata

from ..models import (
    Candidate,
    Dataset,
    EngineResult,
    EngineState,
    Evidence,
    Observations,
    Question,
    QuestionOption,
)


WEIGHTS = {"road_region": 3, "landmark": 3, "relation": 2, "direction": 2, "gps": 1}


def _normalise(value: str) -> str:
    chars = []
    for ch in value.lower():
        cat = unicodedata.category(ch)
        if cat[0] in ("L", "M", "N"):
            chars.append(ch)
        else:
            chars.append(" ")
    return re.sub(r"\s+", " ", "".join(chars)).strip()


def _bounded_fuzzy(left: str, right: str) -> float:
    left, right = _normalise(left), _normalise(right)
    if not left or not right:
        return 0.0
    if left == right:
        return 1.0
    if len(left) < 3 or len(right) < 3:
        return 0.0
    ratio = SequenceMatcher(None, left, right).ratio()
    shorter = min(len(left), len(right))
    longer = max(len(left), len(right))
    if shorter / longer < 0.55:
        return 0.0
    return ratio if ratio >= 0.72 else 0.0


def _point_segment_distance(point, start, end) -> float:
    px, py = point.x, point.y
    ax, ay = start.x, start.y
    bx, by = end.x, end.y
    dx, dy = bx - ax, by - ay
    length_squared = dx * dx + dy * dy
    if length_squared == 0:
        return math.hypot(px - ax, py - ay)
    fraction = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_squared))
    closest_x = ax + fraction * dx
    closest_y = ay + fraction * dy
    return math.hypot(px - closest_x, py - closest_y)


def _edge_distance(dataset: Dataset, edge, point) -> float:
    nodes = {node.id: node.point for node in dataset.nodes}
    geometry = edge.geometry
    if geometry:
        return min(
            _point_segment_distance(point, geometry[index], geometry[index + 1])
            for index in range(len(geometry) - 1)
        )
    return min(
        _point_segment_distance(point, nodes[edge.from_node], nodes[edge.to_node]),
        _point_segment_distance(point, nodes[edge.to_node], nodes[edge.from_node]),
    )


def _gps_eligible(dataset: Dataset, observations: Observations) -> bool:
    caller = observations.caller
    if caller.at_scene != "yes" or caller.position is None or caller.radius_m is None or caller.observed_at is None:
        return False
    age = (observations.scenario_clock - caller.observed_at).total_seconds()
    return 0 <= age <= 120


def _road_region_evidence(dataset: Dataset, observations: Observations, edge) -> Evidence:
    parts = []
    supports = []
    fuzzy = False
    if observations.region is not None:
        match = observations.region == edge.region
        supports.append(1.0 if match else -1.0)
        parts.append("region " + ("matches" if match else "conflicts"))
    if observations.road_ref:
        candidates = [edge.road_ref, edge.road_name]
        norm_ref = _normalise(observations.road_ref)
        exact = bool(norm_ref) and any(norm_ref == _normalise(value) for value in candidates)
        ratios = [_bounded_fuzzy(observations.road_ref, value) for value in candidates]
        fuzzy = not exact and max(ratios) > 0
        if exact:
            supports.append(1.0)
            parts.append("road reference matches exactly")
        elif fuzzy:
            supports.append(0.5)
            parts.append("road reference has a bounded fuzzy match")
        else:
            supports.append(-1.0)
            parts.append("road reference conflicts")
    if supports and any(s > 0 for s in supports) and any(s < 0 for s in supports):
        # Never mask an explicit region vs road_ref contradiction by averaging to 0.
        support = -0.5
        parts.append("region and road reference conflict")
    else:
        support = sum(supports) / len(supports) if supports else 0.0
    if support > 1:
        support = 1.0
    return Evidence(
        family="road_region",
        weight=WEIGHTS["road_region"],
        support=support,
        explanation="; ".join(parts) + ".",
        fuzzy=fuzzy,
    )


def _landmark_evidence(dataset: Dataset, observations: Observations, edge) -> Evidence:
    if not observations.landmark:
        return Evidence(family="landmark", weight=WEIGHTS["landmark"], support=0,
                        explanation="Landmark clue is missing.")
    clue = _normalise(observations.landmark)
    matches = []
    for landmark in dataset.landmarks:
        values = [landmark.label, *landmark.aliases]
        exact = bool(clue) and any(clue == _normalise(value) for value in values)
        fuzzy = bool(clue) and any(_bounded_fuzzy(observations.landmark, value) for value in values)
        if exact or fuzzy:
            matches.append((landmark, exact, fuzzy))
    related = [landmark for landmark, exact, fuzzy in matches if edge.id in landmark.related_edge_ids]
    if related:
        exact = any(exact for landmark, exact, fuzzy in matches if landmark in related)
        return Evidence(
            family="landmark",
            weight=WEIGHTS["landmark"],
            support=1.0,
            explanation=("Landmark matches exactly" if exact else "Landmark has a bounded fuzzy match")
                         + " and is related to this edge.",
            fuzzy=not exact,
        )
    if matches:
        return Evidence(family="landmark", weight=WEIGHTS["landmark"], support=-1,
                        explanation="Known landmark is not related to this edge.")
    return Evidence(family="landmark", weight=WEIGHTS["landmark"], support=-1,
                    explanation="Landmark did not match a fixture landmark.")


def _relation_evidence(dataset: Dataset, observations: Observations, edge) -> Evidence | None:
    if not observations.relation:
        return None
    clue = _normalise(observations.relation)
    related = []
    for landmark in dataset.landmarks:
        if edge.id not in landmark.related_edge_ids:
            continue
        related.extend([landmark.label, *landmark.aliases])
    candidates = [edge.road_ref, edge.road_name, *related]
    exact = any(clue == _normalise(value) or (clue and clue in _normalise(value)) for value in candidates)
    fuzzy = any(_bounded_fuzzy(observations.relation, value) for value in candidates)
    if exact or fuzzy:
        return Evidence(family="relation", weight=WEIGHTS["relation"], support=1,
                        explanation="Relationship clue is consistent with this edge.",
                        fuzzy=not exact)
    return Evidence(family="relation", weight=WEIGHTS["relation"], support=-1,
                    explanation="Relationship clue conflicts with this edge.")


def _direction_evidence(observations: Observations, edge) -> Evidence | None:
    if not observations.direction or observations.direction == "unknown":
        return None
    if edge.direction == "unknown":
        return Evidence(family="direction", weight=WEIGHTS["direction"], support=0,
                        explanation="Edge direction is unknown.")
    match = observations.direction == edge.direction
    return Evidence(family="direction", weight=WEIGHTS["direction"],
                    support=1 if match else -1,
                    explanation="Reported direction " + ("matches" if match else "conflicts") + " edge direction.")


def _gps_evidence(dataset: Dataset, observations: Observations, edge) -> Evidence:
    caller = observations.caller
    eligible = _gps_eligible(dataset, observations)
    if not eligible:
        return Evidence(family="gps", weight=WEIGHTS["gps"], support=0,
                        explanation="GPS is stale, displaced or caller position is unverified; ignored as positive evidence.")
    distance = _edge_distance(dataset, edge, caller.position)
    within = distance <= (caller.radius_m or 0)
    if within:
        support = max(0.1, 1 - distance / max(float(caller.radius_m or 1), 1))
        return Evidence(family="gps", weight=WEIGHTS["gps"], support=round(support, 6),
                        explanation="Recent scene GPS is within the supplied radius.")
    return Evidence(family="gps", weight=WEIGHTS["gps"], support=0,
                    explanation="Recent scene GPS is outside this edge radius; ignored as positive evidence.")


def _question(dataset: Dataset, candidates: list[Candidate], observations: Observations,
              answered: tuple[str, ...]) -> Question | None:
    if not candidates or len(candidates) < 2:
        return None
    edge_by_id = {edge.id: edge for edge in dataset.edges}
    edge_ids = [candidate.edge_id for candidate in candidates]

    if not observations.direction and len({edge_by_id[i].direction for i in edge_ids if edge_by_id[i].direction != "unknown"}) >= 2:
        directions = [d for d in ("northbound", "southbound", "eastbound", "westbound")
                      if d in {edge_by_id[i].direction for i in edge_ids}]
        if len(directions) >= 2 and "q-direction" not in answered:
            return Question(
                id="q-direction", field="direction",
                prompt="Which travel direction is known for this incident?",
                options=[QuestionOption(id="dir-" + d, label=d.replace("bound", " bound"), value=d) for d in directions[:4]],
            )

    if not observations.road_ref:
        refs = []
        for edge_id in edge_ids:
            ref = edge_by_id[edge_id].road_ref
            if ref not in refs:
                refs.append(ref)
        if len(refs) >= 2 and "q-road-ref" not in answered:
            return Question(
                id="q-road-ref", field="road_ref", prompt="Which fictional road reference applies?",
                options=[QuestionOption(id="road-" + str(i), label=ref, value=ref) for i, ref in enumerate(refs[:12])],
            )

    if not observations.landmark:
        landmark_labels = []
        for landmark in dataset.landmarks:
            if any(edge_id in landmark.related_edge_ids for edge_id in edge_ids) and landmark.label not in landmark_labels:
                landmark_labels.append(landmark.label)
        if len(landmark_labels) >= 2 and "q-landmark" not in answered:
            return Question(
                id="q-landmark", field="landmark", prompt="Which known fictional landmark is nearest?",
                options=[QuestionOption(id="landmark-" + str(i), label=label, value=label)
                         for i, label in enumerate(landmark_labels[:12])],
            )
    return None


def assess(dataset: Dataset, observations: Observations,
           answered_question_ids: tuple[str, ...]) -> EngineResult:
    candidates = []
    warnings = []
    for edge in dataset.edges:
        evidence = []
        if observations.region is not None or observations.road_ref:
            evidence.append(_road_region_evidence(dataset, observations, edge))
        if observations.landmark:
            evidence.append(_landmark_evidence(dataset, observations, edge))
        relation = _relation_evidence(dataset, observations, edge)
        if relation:
            evidence.append(relation)
        direction = _direction_evidence(observations, edge)
        if direction:
            evidence.append(direction)
        if observations.caller.at_scene == "yes" or observations.caller.position is not None:
            evidence.append(_gps_evidence(dataset, observations, edge))

        score = sum(item.weight * item.support for item in evidence)
        candidates.append(Candidate(edge_id=edge.id, score=round(score, 6), evidence=evidence))

    candidates.sort(key=lambda item: (-item.score, item.edge_id))

    supplied = any([
        observations.region, observations.road_ref, observations.landmark,
        observations.relation, observations.direction not in (None, "unknown"),
        observations.caller.at_scene == "yes",
    ])
    if not supplied:
        warnings.append("No usable incident attributes were supplied.")
        return EngineResult(state=EngineState.INSUFFICIENT, candidates=[],
                            question=None, warnings=warnings)

    has_text_clue = any([
        observations.region, observations.road_ref, observations.landmark,
        observations.relation, observations.direction not in (None, "unknown"),
    ])
    if not has_text_clue and not any(
        evidence.family == "gps" and evidence.support > 0
        for candidate in candidates
        for evidence in candidate.evidence
    ):
        warnings.append("Only missing or off-map location evidence was supplied.")
        return EngineResult(state=EngineState.INSUFFICIENT, candidates=[],
                            question=None, warnings=warnings)

    if observations.caller.at_scene == "yes" and not _gps_eligible(dataset, observations):
        warnings.append("GPS is stale, displaced or unverified and was not used as positive incident evidence.")

    top = candidates[0]
    positives = [item for item in top.evidence if item.support > 0]
    has_negative = any(item.support < 0 for item in top.evidence)
    gap = top.score - candidates[1].score if len(candidates) > 1 else top.score
    top_edge = next(edge for edge in dataset.edges if edge.id == top.edge_id)

    region_conflict = (
        observations.region is not None
        and not any(edge.region == observations.region for edge in dataset.edges)
    )
    road_conflict = False
    if observations.road_ref:
        norm_road = _normalise(observations.road_ref)
        road_conflict = not norm_road or not any(
            norm_road == _normalise(value)
            or _bounded_fuzzy(observations.road_ref, value)
            for edge in dataset.edges
            for value in (edge.road_ref, edge.road_name)
        )
    cross_region_conflict = (
        observations.region is not None
        and observations.road_ref is not None
        and not any(
            edge.region == observations.region
            and (
                bool(_normalise(observations.road_ref))
                and _normalise(observations.road_ref) in (_normalise(edge.road_ref), _normalise(edge.road_name))
                or any(_bounded_fuzzy(observations.road_ref, v) for v in (edge.road_ref, edge.road_name))
            )
            for edge in dataset.edges
        )
    )
    if region_conflict or road_conflict or cross_region_conflict:
        state = EngineState.CONFLICT
        warnings.append("Supplied region or road reference conflicts with fixture data.")
    elif (len(positives) >= 2 and not has_negative and gap >= 2
          and observations.region is not None and top_edge.region == observations.region
          and top_edge.direction != "unknown" and top_edge.access != "unknown"):
        state = EngineState.PROVISIONAL
    elif all(item.score == candidates[0].score for item in candidates):
        state = EngineState.AMBIGUOUS
        warnings.append("Candidates are tied; evidence is insufficient for a provisional result.")
    elif gap < 2:
        state = EngineState.AMBIGUOUS
        warnings.append("Leading candidates are not sufficiently separated.")
    else:
        state = EngineState.AMBIGUOUS
        if has_negative:
            warnings.append("Leading candidate has conflicting evidence; resolve the conflict before confirming.")
        elif len(positives) < 2:
            warnings.append("Fewer than two independent evidence families support the leading candidate.")
        elif observations.region is None or top_edge.region != observations.region:
            warnings.append("Observed region does not confirm the leading candidate.")
        elif top_edge.direction == "unknown" or top_edge.access == "unknown":
            warnings.append("Leading candidate has unknown direction or access in map data.")

    question = _question(dataset, candidates, observations, tuple(answered_question_ids))
    if state == EngineState.PROVISIONAL:
        question = None
    return EngineResult(state=state, candidates=candidates, question=question, warnings=warnings)
