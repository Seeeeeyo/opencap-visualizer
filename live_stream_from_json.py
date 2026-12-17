import asyncio
import copy
import json
import re
import socket
import sys
import time
from pathlib import Path

import websockets


"""
Simple WebSocket server that streams frames from an existing visualizer JSON
file one-by-one so we can test real-time visualization without running IK.

Playback is paced using the actual timestamps in the JSON so that, on
average, wall-clock time matches recorded time (optionally scaled by a
speed factor), unless you pass --stream-hz to use a fixed wall-clock cadence instead.

Usage (single subject):
    python live_stream_from_json.py subject.json [speed]

Usage (two subjects):
    python live_stream_from_json.py subject1.json subject2.json [speed]

Low-rate test (6 Hz wall clock, optional speed factor still applies):
    python live_stream_from_json.py subject.json --stream-hz 6

Coloring options:
    # Uniform color per subject
    --subject-colors "#d3d3d3,#4995e0"

    # Whole-model transparency per subject (0=invisible, 1=opaque)
    --subject-opacity 0.5,0.8

    # Same per-bone style applied to both subjects
    --body-style '{"pelvis": {"color": "#ff0000"}, "femur_r": {"color": "#00ff00"}}'

    # Different per-bone styles for each subject (JSON array, one dict per subject)
    --body-style '[{"pelvis": {"color": "#ff0000"}}, {"pelvis": {"color": "#0000ff"}}]'

Camera options:
    # Anatomical presets (recommended for OpenCap data):
    #   anterior       – facing the subject's front
    #   posterior      – behind the subject
    #   sagittal_right – subject's right side
    #   sagittal_left  – subject's left side
    #   superior       – looking down from above
    #   inferior       – looking up from below
    --camera anterior

    # Generic axis presets: front | back | left | right | top | bottom | isometric | default
    #   corner views:   frontTopRight | frontTopLeft | backTopRight | backTopLeft | ...
    --camera front

    # Exact position + look-at target (meters)
    --camera '{"position": [3, 2, -4], "target": [0, 1, 0]}'

    # Named preset + "up" override (controls which direction faces screen-top; useful for
    # top/bottom views where you want to spin the orientation).
    # "up" is a world-space vector that faces the top of the screen.
    # Examples for a superior (top-down) view:
    #   anterior (+X) faces screen-top:  --camera '{"view":"superior","up":[1,0,0]}'
    #   posterior (-X) faces screen-top: --camera '{"view":"superior","up":[-1,0,0]}'
    #   sagittal_right (+Z) faces up:    --camera '{"view":"superior","up":[0,0,1]}'
    --camera '{"view": "superior", "up": [1, 0, 0]}'

    # Position + target + up (full control):
    --camera '{"position": [0, 5, 0], "target": [0, 1, 0], "up": [1, 0, 0]}'

Model options:
    # Single model for all subjects (folder_name from the visualizer model list)
    --model LaiArnold
    --model Hu_ISB_shoulder
    --model LaiUhlrich_Hu

    # Different model per subject (comma-separated, one per subject)
    --model "LaiArnold,Hu_ISB_shoulder"
    --model "LaiUhlrich_Hu,LaiArnold"

Server:
    # If default port 8765 is already in use, pick another:
    --port 8766

    # Emit frames at a fixed wall-clock rate (e.g. 6 Hz) for testing low-rate streams;
    # the visualizer can interpolate between keyframes for smooth motion at display rate.
    # Downsamples the JSON timeline to match the target rate, then sleeps 1/stream_hz between sends.
    --stream-hz 6

Repetition counter (shown in the visualizer as current/total, e.g. 3/10):
    --rep 3 --reps 10

Interactive commands (type while the server is running):
    notify Good job!                  → info banner on the visualizer
    notify success Great technique!   → colored banner (info/success/warning/error)
    notify success size=32 Great technique! → colored banner with larger text
    dismiss                           → dismiss the current notification banner
    camera anterior                                      → update the viewer camera without reloading subjects
    camera {"position":[3,2,-4]}                         → exact camera position (optional target/up)
    camera {"view":"superior","up":[1,0,0]}              → preset + up vector (anterior faces screen-top)
    camera {"position":[0,5,0],"target":[0,1,0],"up":[1,0,0]}  → full position+target+up control
    panels 2 anterior sagittal_right  → split view: 2 panels with named presets
    panels 3 anterior sagittal_right superior
    panels 4 anterior sagittal_right superior posterior
    panels [{"view":"anterior"},{"position":[3,2,-4],"target":[0,1,0]}]
    target {"objectType":"sphere","size":0.15,"position":[0.5,1.0,0],"rotation":[0,0,0],"color":"#ff3b30"} → scene-fixed target
    target {"color":"#2ecc71"}      → partial target update, e.g. change color mid-trial
    target off                         → hide the live 3D target
    scores 85 72 90 68 88 [label1 ...] [colors: g o r g o] [title: text] → trial scores (g/r/o = green/red/orange)
    hidescores                        → hide the trial scores plot
    reps 3 10                         → show repetition counter as 3/10
    hidereps                          → hide the repetition counter
    hide subject_0                    → hide a subject
    show subject_0                    → show a subject
    help                              → list all commands

Then in the browser connect to ws://localhost:8765 from the visualizer.

Same WiFi (stream on one computer, view on another):
  The server binds to all interfaces (0.0.0.0). On the streaming machine, run this script;
  on the viewing machine open the visualizer and set WebSocket URL to ws://<streaming-IP>:8765
  (e.g. ws://192.168.1.50:8765). If you use https://visualizer.opencap.ai, browsers block
  ws:// (mixed content); run the visualizer locally (npm run serve) on the viewing machine
  and use the ws:// URL there, or use a tunnel (e.g. ngrok) for wss://.
"""

DEFAULT_JSON_PATH = Path(__file__).parent / "mono.json"

# ---------------------------------------------------------------------------
# Connected clients registry – lets helper functions reach all open sockets
# ---------------------------------------------------------------------------
_CONNECTED_CLIENTS: set = set()

_NOTIFICATION_LEVELS = {"info", "success", "warning", "error"}


def _normalize_notification_font_size(font_size):
    """Normalize supported notification font-size inputs to CSS lengths."""
    if isinstance(font_size, (int, float)) and font_size > 0:
        return f"{font_size:g}px"

    if isinstance(font_size, str):
        value = font_size.strip()
        if not value:
            return None
        if re.fullmatch(r"\d+(\.\d+)?", value):
            return f"{value}px"
        if re.fullmatch(r"\d+(\.\d+)?(px|rem|em|vw|vh|%)", value):
            return value

    return None


def _parse_notify_command(rest: str):
    """
    Parse `notify` command arguments.

    Supported forms:
      notify <message>
      notify <level> <message>
      notify size=<font-size> <message>
      notify <level> size=<font-size> <message>
    """
    tokens = rest.split()
    if not tokens:
        return None

    level = "info"
    font_size = None

    if tokens[0].lower() in _NOTIFICATION_LEVELS:
        level = tokens.pop(0).lower()

    if tokens and tokens[0].lower().startswith("size="):
        font_size = tokens.pop(0).split("=", 1)[1]

    message = " ".join(tokens).strip()
    if not message:
        return None

    return level, font_size, message


async def send_notification(
    message=None,
    messages=None,
    level: str = "info",
    duration: int = 5000,
    font_size=None,
    append: bool = False,
):
    """
    Show a notification banner on every connected visualizer client.

    message  : single banner text; use "\\n" for line breaks within one banner
    messages : list of strings, each shown as a separate stacked banner
    level    : "info" | "success" | "warning" | "error"
    duration : how long (ms) the banner stays visible (0 = until dismissed)
    font_size: optional CSS font size (for example 32, "32px", or "1.8rem")
    append   : when True, add banners without clearing existing ones

    Can also be called programmatically when embedding this script:
        asyncio.run(send_notification("Great job!", level="success", font_size=32))
        asyncio.run(send_notification(messages=["Feedback A", "Feedback B"]))
    """
    payload = {"type": "notification", "level": level, "duration": duration}
    normalized_font_size = _normalize_notification_font_size(font_size)
    if normalized_font_size:
        payload["fontSize"] = normalized_font_size
    if append:
        payload["append"] = True

    if messages:
        payload["messages"] = [str(item) for item in messages if item is not None and str(item).strip()]
    elif message is not None:
        payload["message"] = str(message)
    else:
        payload["message"] = ""

    msg = json.dumps(payload)
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_dismiss_notification():
    """Dismiss (hide) the current notification banner on every connected visualizer client."""
    msg = json.dumps({"type": "dismissNotification"})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_subject_visibility(subject_id: str, visible: bool):
    """
    Hide or show a subject on every connected visualizer client.

    subject_id : the subject ID used in the init message, typically the JSON file
                 stem (e.g. "s1" for s1.json)
    visible    : True to show, False to hide
    """
    msg = json.dumps({"type": "subjectVisibility", "subjectId": subject_id, "visible": visible})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def hide_subject(subject_id: str):
    """Hide a subject on every connected visualizer client."""
    await send_subject_visibility(subject_id, False)


async def show_subject(subject_id: str):
    """Show a subject on every connected visualizer client."""
    await send_subject_visibility(subject_id, True)


_COLOR_MAP = {"g": "green", "o": "orange", "r": "red"}


async def send_trial_scores(
    scores: list,
    labels: list | None = None,
    title: str | None = None,
    colors: list[str] | None = None,
):
    """
    Show the trial scores plot on every connected visualizer client.

    scores : list of numbers (0–100, percentages); the number of bars matches len(scores)
    labels : optional list of strings for bar labels (truncated to len(scores) if longer)
    title : optional string for the plot title
    colors : optional list of chars: g=green, o=orange, r=red (truncated to len(scores) if longer)
    """
    n = len(scores)
    msg = {"type": "trialScores", "scores": scores}
    if labels:
        msg["labels"] = labels[:n]
    if title:
        msg["title"] = str(title).strip()
    if colors:
        validated = [
            c if c.lower() in _COLOR_MAP else "g"
            for c in [str(x).lower()[0] for x in colors[:n]]
        ]
        msg["colors"] = validated
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(json.dumps(msg))
        except Exception:
            pass


async def send_hide_scores():
    """Hide the trial scores plot on every connected visualizer client."""
    msg = json.dumps({"type": "hideScores"})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


def _normalize_repetition(current, total):
    """Validate repetition counter values; returns (current, total) or None."""
    try:
        cur = int(current)
        tot = int(total)
    except (TypeError, ValueError):
        return None
    if tot < 1 or cur < 0:
        return None
    return cur, tot


async def send_repetition(current: int, total: int):
    """Show a repetition counter (current/total) on every connected visualizer client."""
    normalized = _normalize_repetition(current, total)
    if normalized is None:
        raise ValueError("current and total must be integers with total >= 1 and current >= 0")
    cur, tot = normalized
    msg = json.dumps({"type": "repetition", "current": cur, "total": tot})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_hide_repetition():
    """Hide the repetition counter on every connected visualizer client."""
    msg = json.dumps({"type": "hideRepetition"})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_target(
    object_type: str = "sphere",
    size: float = 0.15,
    position: list[float] | tuple[float, float, float] = (0.5, 1.0, 0.0),
    rotation: list[float] | tuple[float, float, float] | None = None,
    visible: bool = True,
    subject_id: str | None = None,
    color: str = "#ff3b30",
    opacity: float = 0.9,
):
    """
    Show or update a scene-fixed 3D target on every connected visualizer client.

    object_type: sphere | box | cylinder | ring
    size       : target diameter/extent in meters
    position   : [x, y, z] meters from the scene origin
    rotation   : optional [x, y, z] degrees around world axes
    """
    payload = {
        "objectType": object_type,
        "size": float(size),
        "position": [float(v) for v in position[:3]],
        "visible": bool(visible),
        "color": color,
        "opacity": float(opacity),
    }
    if rotation is not None:
        payload["rotation"] = [float(v) for v in rotation[:3]]
    if subject_id:
        payload["subjectId"] = subject_id
    msg = json.dumps({"type": "target", "target": payload})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_target_update(**target):
    """Send a partial live target update, preserving unspecified fields in the viewer."""
    payload = {key: value for key, value in target.items() if value is not None}
    if not payload:
        return
    msg = json.dumps({"type": "target", "target": payload})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def hide_target():
    """Hide the live 3D target on every connected visualizer client."""
    msg = json.dumps({"type": "target", "target": {"visible": False}})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_capture_camera(position=None, rotation=None, visible=True):
    """Update the physical iPhone: world meters, XYZ Euler degrees, rear lens +Z."""
    payload = {"visible": bool(visible)}
    if position is not None:
        payload["position"] = list(position)
    if rotation is not None:
        payload["rotation"] = list(rotation)
    msg = json.dumps({"type": "captureCamera", "captureCamera": payload})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_camera(camera: "dict | str | None"):
    """
    Update the primary camera on every connected visualizer client.

    camera : preset string (e.g. "anterior") or dict with
             {"view": "anterior"} or {"position": [x, y, z], "target": [x, y, z]}
    """
    if camera is None:
        return
    payload = camera if isinstance(camera, dict) else {"view": camera}
    msg = json.dumps({"type": "camera", "camera": payload})
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


async def send_camera_panels(
    panels: "list | dict",
    split_view_count: "int | None" = None,
):
    """
    Update split-view panels on every connected visualizer client.

    panels : list of preset strings and/or dicts, e.g.
             ["anterior", "sagittal_right"]
             [{"view": "anterior"}, {"position": [3, 2, -4], "target": [0, 1, 0]}]
    split_view_count : optional panel count (1–4); defaults to len(panels)
    """
    if not panels:
        return
    msg_obj = {"type": "camera", "panels": panels}
    if split_view_count is not None:
        msg_obj["splitViewCount"] = int(split_view_count)
    msg = json.dumps(msg_obj)
    for ws in list(_CONNECTED_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            pass


def _estimate_fps(time_array):
    if not isinstance(time_array, list) or len(time_array) < 2:
        return 60.0
    duration = time_array[-1] - time_array[0]
    if duration <= 0:
        return 60.0
    fps = (len(time_array) - 1) / duration
    # Clamp to a reasonable range
    fps = max(10.0, min(120.0, fps))
    return fps


async def stream_from_json(
    websocket,
    json_paths,
    speed: float = 1.0,
    body_style: dict | None = None,
    subject_colors: list[str] | None = None,
    subject_opacity: list[float] | None = None,
    camera: "dict | str | None" = None,
    models: "list[str] | None" = None,
    stream_hz: float | None = None,
    repetition: "tuple[int, int] | None" = None,
    capture_camera: "dict | None" = None,
):
    """
    Stream one or two visualizer JSON files over WebSocket in (optionally downsampled)
    real time.

    body_style: flat dict  { bodyName: { "visible": bool, "color": "#RRGGBB" } } applied to every
                subject, OR a JSON array [ {subject1 styles}, {subject2 styles} ] for per-subject
                per-bone control.
    subject_colors: list of hex color strings, one per subject (e.g. ["#d3d3d3", "#4995e0"]).
                    Colors every bone of that subject uniformly. Takes priority over body_style.
    subject_opacity: list of floats 0-1, one per subject (e.g. [0.5, 0.8]). Whole-model transparency.
    repetition: optional (current, total) shown in the visualizer as current/total.

    Protocol:
      init:
        {
          "type": "init",
          "frameRate": <fps_after_downsample_and_speed>,
          "subjects": [
            { "id": "subj1", "label": "Subject 1", "bodies": { ... }, "bodyStyle": { ... } },
            { "id": "subj2", "label": "Subject 2", "bodies": { ... }, "bodyStyle": { ... } }
          ],
          "bodies": { ... },   // flat, first subject only (single-subject frontend compat)
          "bodyStyle": { ... }, // optional global per-body visibility/color
          "repetition": { "current": 3, "total": 10 }  // optional counter overlay
        }

      frame:
        {
          "type": "frame",
          "streams": {
            "subj1": { "time": t, "bodies": { ... } },
            "subj2": { "time": t, "bodies": { ... } }
          }
        }
    """
    if speed <= 0:
        speed = 1.0

    # Load all JSON files
    data_list = []
    for path in json_paths:
        with path.open("r", encoding="utf-8") as f:
            data_list.append(json.load(f))

    if not data_list:
        raise ValueError("No JSON data loaded")

    # Use first JSON's time as master
    master_time = data_list[0].get("time", [])
    if not isinstance(master_time, list) or not master_time:
        raise ValueError("Master JSON must contain a non-empty 'time' array")

    fps = _estimate_fps(master_time)
    print(f"Estimated FPS from master JSON: {fps:.2f}, speed factor: {speed:.2f}")

    # Basic consistency check for other subjects
    for i, data in enumerate(data_list[1:], start=2):
        t = data.get("time", [])
        if not isinstance(t, list) or not t:
            print(f"Warning: subject {i} has invalid or empty 'time' array; using master timing.")
            continue
        if len(t) != len(master_time) or abs(t[0] - master_time[0]) > 1e-3 or abs(t[-1] - master_time[-1]) > 1e-3:
            print(
                f"Warning: subject {i} time array differs from master; "
                "assuming roughly aligned and sampling by index."
            )

    # Decide downsampling: default cap ~30 Hz on the recorded timeline; optional --stream-hz
    # picks a different target (e.g. 6 Hz) for both downsampling and fixed wall-clock pacing.
    target_fps = float(stream_hz) if stream_hz is not None and stream_hz > 0 else 30.0
    num_frames = len(master_time)
    start_time = master_time[0]

    if fps <= target_fps:
        kept_indices = list(range(num_frames))
        effective_base_fps = fps
    else:
        period = 1.0 / target_fps
        kept_indices = []
        next_t = start_time
        tol = period * 0.25
        for idx, t_val in enumerate(master_time):
            if t_val + tol >= next_t:
                kept_indices.append(idx)
                next_t += period
        if kept_indices and kept_indices[-1] != num_frames - 1:
            kept_indices.append(num_frames - 1)
        duration = master_time[kept_indices[-1]] - master_time[kept_indices[0]]
        effective_base_fps = (len(kept_indices) - 1) / duration if duration > 0 else target_fps

    pacing_note = (
        f"fixed wall-clock ~{stream_hz * speed:.2f} Hz"
        if stream_hz is not None and stream_hz > 0
        else "recorded timeline"
    )
    print(
        f"Downsampling from ~{fps:.2f} Hz to ~{effective_base_fps:.2f} Hz "
        f"({len(kept_indices)}/{num_frames} frames), pacing: {pacing_note}"
    )

    # Build subjects metadata for init
    subjects_meta = []
    subject_ids = []
    for idx, (path, data) in enumerate(zip(json_paths, data_list), start=1):
        bodies = data.get("bodies", {})
        if not isinstance(bodies, dict) or not bodies:
            raise ValueError(f"JSON {path} must contain a non-empty 'bodies' dict")
        bodies_meta = {}
        for name, bd in bodies.items():
            bodies_meta[name] = {
                "attachedGeometries": bd.get("attachedGeometries", []),
                "scaleFactors": bd.get("scaleFactors", [1.0, 1.0, 1.0]),
            }
        # Construct a unique and stable subject id from the file stem
        base_id = path.stem
        subject_id = base_id
        # Ensure uniqueness in case of duplicate filenames
        suffix = 2
        while subject_id in subject_ids:
            subject_id = f"{base_id}_{suffix}"
            suffix += 1
        subject_ids.append(subject_id)

        # Resolve model for this subject:
        # models list is indexed by subject position (0-based); a single entry applies to all.
        model: str | None = None
        if models:
            model = models[idx - 1] if idx - 1 < len(models) else models[0]

        subject_entry: dict = {
            "id": subject_id,
            "label": path.stem,
            "bodies": bodies_meta,
        }
        if model:
            subject_entry["model"] = model

        # Per-subject bodyStyle resolution (highest to lowest priority):
        #   1. --subject-colors entry for this subject (single hex color → all bodies)
        #   2. --body-style entry for this subject when body_style is a list
        #   3. --body-style as a flat dict (applied to every subject)
        color = subject_colors[idx - 1] if subject_colors and idx - 1 < len(subject_colors) else None
        if color:
            subject_entry["bodyStyle"] = {name: {"color": color} for name in bodies_meta}
        elif isinstance(body_style, list):
            if idx - 1 < len(body_style) and isinstance(body_style[idx - 1], dict):
                subject_entry["bodyStyle"] = body_style[idx - 1]
        elif body_style:
            subject_entry["bodyStyle"] = body_style

        # Whole-model transparency (--subject-opacity): apply to all bodies
        if subject_opacity and idx - 1 < len(subject_opacity):
            opacity_val = subject_opacity[idx - 1]
            opacity_val = max(0.0, min(1.0, float(opacity_val)))
            if subject_entry.get("bodyStyle") is not None:
                subject_entry["bodyStyle"] = copy.deepcopy(subject_entry["bodyStyle"])
            else:
                subject_entry["bodyStyle"] = {}
            for name in bodies_meta:
                subject_entry["bodyStyle"].setdefault(name, {})["opacity"] = opacity_val

        subjects_meta.append(subject_entry)

    nominal_fps = (
        stream_hz * speed
        if stream_hz is not None and stream_hz > 0
        else effective_base_fps * speed
    )
    init_msg = {
        "type": "init",
        # Inform client about nominal frame rate (after speed scaling)
        "frameRate": nominal_fps,
        "subjects": subjects_meta,
    }
    # Single-subject frontend compatibility: send flat bodies (and bodyStyle) at top level
    if len(subjects_meta) == 1:
        init_msg["bodies"] = subjects_meta[0]["bodies"]
    if body_style and not isinstance(body_style, list):
        init_msg["bodyStyle"] = body_style
    if camera is not None:
        if isinstance(camera, dict) and camera.get("panels"):
            init_msg["splitViewCount"] = camera.get("splitViewCount", len(camera["panels"]))
            init_msg["panels"] = camera["panels"]
        else:
            init_msg["camera"] = camera if isinstance(camera, dict) else {"view": camera}
    if repetition is not None:
        cur, tot = repetition
        init_msg["repetition"] = {"current": int(cur), "total": int(tot)}
    # The first JSON may contain a fixed pose or a pose per original frame.
    capture_poses = data_list[0].get("captureCamera")
    initial_capture = capture_camera if capture_camera is not None else (
        capture_poses[kept_indices[0]] if isinstance(capture_poses, list) and kept_indices
        and kept_indices[0] < len(capture_poses) else capture_poses if isinstance(capture_poses, dict) else None
    )
    if initial_capture is not None:
        init_msg["captureCamera"] = initial_capture
    await websocket.send(json.dumps(init_msg))
    print(f"  Subject IDs: {subject_ids}  (use these with hide/show commands)")
    if repetition is not None:
        print(f"  Repetition counter: {repetition[0]}/{repetition[1]}")

    # Give the client a brief moment to load meshes
    await asyncio.sleep(1.0)

    # Stream frames in a loop; when we reach the end, loop again.
    use_fixed_hz = stream_hz is not None and stream_hz > 0
    wall_period = (1.0 / (stream_hz * speed)) if use_fixed_hz else None

    while True:
        loop_start_wall = time.perf_counter()
        for frame_idx in kept_indices:
            if not use_fixed_hz:
                # Pace against recorded timeline (scaled by speed).
                recorded_t = master_time[frame_idx] - start_time
                target_elapsed = recorded_t / speed
                now_elapsed = time.perf_counter() - loop_start_wall
                delay = target_elapsed - now_elapsed
                if delay > 0:
                    await asyncio.sleep(delay)

            t_val = master_time[frame_idx]

            # Build per-subject streams using the same subject ids as in init
            streams = {}
            for subject_id, data in zip(subject_ids, data_list):
                bodies = data.get("bodies", {})
                frame_bodies = {}
                for name, bd in bodies.items():
                    rotations = bd.get("rotation", [])
                    translations = bd.get("translation", [])
                    if frame_idx >= len(rotations) or frame_idx >= len(translations):
                        continue
                    frame_bodies[name] = {
                        "rotation": rotations[frame_idx],
                        "translation": translations[frame_idx],
                    }
                streams[subject_id] = {
                    "time": t_val,
                    "bodies": frame_bodies,
                }

            frame_msg = {
                "type": "frame",
                "streams": streams,
            }
            if capture_camera is not None:
                frame_msg["captureCamera"] = capture_camera
            elif isinstance(capture_poses, list) and frame_idx < len(capture_poses):
                frame_msg["captureCamera"] = capture_poses[frame_idx]
            tick_start = time.perf_counter()
            await websocket.send(json.dumps(frame_msg))

            if use_fixed_hz and wall_period is not None:
                elapsed = time.perf_counter() - tick_start
                wait = wall_period - elapsed
                if wait > 0:
                    await asyncio.sleep(wait)


_CAMERA_PRESETS = {
    # Generic axis-aligned presets (visualizer coordinate names)
    "front", "back", "left", "right", "top", "bottom",
    "isometric", "default",
    "frontTopRight", "frontTopLeft", "frontBottomRight", "frontBottomLeft",
    "backTopRight", "backTopLeft", "backBottomRight", "backBottomLeft",
    # OpenCap anatomical aliases (map to the correct axis for a standing subject)
    "anterior",      # frontal plane, facing subject  (+X in OpenCap) = same as 'right'
    "posterior",     # behind subject                 (-X in OpenCap) = same as 'left'
    "sagittal_right", # subject's right side          (+Z in OpenCap) = same as 'front'
    "sagittal_left",  # subject's left side           (-Z in OpenCap) = same as 'back'
    "superior",      # looking down                   (+Y)            = same as 'top'
    "inferior",      # looking up                     (-Y)            = same as 'bottom'
}


def _parse_camera(arg: str) -> "dict | str | None":
    """Parse --camera: a named preset string or inline JSON with position/target/up.

    Named presets: front | back | left | right | top | bottom | isometric | default
                   frontTopRight | frontTopLeft | backTopRight | backTopLeft | ...

    JSON format (position-based):
      {"position": [x, y, z], "target": [x, y, z], "up": [x, y, z]}
        - target defaults to [0, 1, 0] if omitted
        - up defaults to [0, 1, 0] (world up) if omitted; override to rotate the view

    JSON format (preset + optional up/mirror overrides):
      {"view": "anterior", "mirror": true}
        - Horizontally mirrors the rendered view (useful for front-facing live biofeedback).
      {"view": "superior", "up": [1, 0, 0]}
        - Useful for top/bottom views: "up" controls which direction faces the screen top.
        - For a top-down view with the subject's anterior (+X) facing screen-up: "up":[1,0,0]
        - For a top-down view with the subject's posterior (-X) facing screen-up: "up":[-1,0,0]
    """
    if not arg or not arg.strip():
        return None
    arg = arg.strip()
    if arg in _CAMERA_PRESETS:
        return arg  # plain preset name
    # Try JSON
    try:
        data = json.loads(arg)
        if isinstance(data, dict) and ("position" in data or "view" in data or "mirror" in data):
            return data
        print(f"--camera JSON must contain a 'position', 'view', or 'mirror' key; got: {arg[:60]}")
        return None
    except json.JSONDecodeError:
        print(f"Unknown --camera value '{arg}'. Valid presets: {sorted(_CAMERA_PRESETS)}")
        return None


def _parse_panels_command(rest: str) -> "tuple[int | None, list | None]":
    """Parse interactive panels command.

    panels 2 anterior sagittal_right
    panels [{"view":"anterior"},{"view":"sagittal_right"}]
    """
    if not rest or not rest.strip():
        return None, None
    rest = rest.strip()
    if rest.startswith("["):
        try:
            panels = json.loads(rest)
            if isinstance(panels, list) and panels:
                return len(panels), panels
        except json.JSONDecodeError:
            print("Invalid panels JSON array")
        return None, None

    tokens = rest.split()
    if len(tokens) < 2:
        return None, None
    try:
        count = int(tokens[0])
    except ValueError:
        print("Usage: panels <count> <preset|json> ...")
        return None, None
    if count < 1 or count > 4:
        print("Panel count must be between 1 and 4")
        return None, None

    presets = tokens[1:]
    if len(presets) != count:
        print(f"Expected {count} panel preset(s), got {len(presets)}")
        return None, None

    panels = []
    for preset in presets:
        parsed = _parse_camera(preset)
        if parsed is None:
            return None, None
        panels.append(parsed)
    return count, panels


def _parse_body_style(arg: str) -> "dict | list | None":
    """Parse --body-style: either a path to a JSON file or inline JSON string.

    Accepts:
      - A flat dict:  {"pelvis": {"color": "#ff0000"}, ...}   → same style for every subject
      - A JSON array: [{"pelvis": {"color": "#ff0000"}}, {"pelvis": {"color": "#0000ff"}}]
                       → per-subject styles indexed by position
    """
    if not arg or not arg.strip():
        return None
    arg = arg.strip()
    # Inline JSON: try parse first to avoid path.is_file() on long strings (OS "file name too long")
    if arg.startswith("{") or arg.startswith("["):
        try:
            return json.loads(arg)
        except json.JSONDecodeError:
            print(f"Invalid body-style JSON: {arg[:60]}...")
            return None
    path = Path(arg)
    if path.is_file():
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    try:
        return json.loads(arg)
    except json.JSONDecodeError:
        print(f"Invalid body-style (not a file or JSON): {arg[:60]}...")
        return None


async def main():
    args = sys.argv[1:]

    # Extract --body-style if present
    body_style = None
    if "--body-style" in args:
        idx = args.index("--body-style")
        if idx + 1 < len(args):
            body_style = _parse_body_style(args[idx + 1])
            args = args[:idx] + args[idx + 2 :]
        else:
            args = args[:idx] + args[idx + 1 :]

    # Extract --subject-colors if present (comma-separated hex colors, one per subject)
    # e.g. --subject-colors "#d3d3d3,#4995e0"
    subject_colors: list[str] | None = None
    if "--subject-colors" in args:
        idx = args.index("--subject-colors")
        if idx + 1 < len(args):
            subject_colors = [c.strip() for c in args[idx + 1].split(",")]
            args = args[:idx] + args[idx + 2 :]
        else:
            args = args[:idx] + args[idx + 1 :]

    # Extract --subject-opacity if present (comma-separated floats 0-1, one per subject)
    # e.g. --subject-opacity 0.5,0.8
    subject_opacity: list[float] | None = None
    if "--subject-opacity" in args:
        idx = args.index("--subject-opacity")
        if idx + 1 < len(args):
            raw = [x.strip() for x in args[idx + 1].split(",")]
            subject_opacity = []
            for v in raw:
                try:
                    f = float(v)
                    subject_opacity.append(max(0.0, min(1.0, f)))
                except ValueError:
                    print(f"Invalid opacity '{v}' in --subject-opacity, skipping")
            args = args[:idx] + args[idx + 2 :]
        else:
            args = args[:idx] + args[idx + 1 :]

    capture_camera = None
    if "--capture-camera" in args:
        idx = args.index("--capture-camera")
        try:
            capture_camera = json.loads(args[idx + 1])
            if not isinstance(capture_camera, dict):
                raise ValueError("expected a JSON object")
        except (IndexError, ValueError) as exc:
            raise SystemExit(f"Invalid --capture-camera: {exc}")
        args = args[:idx] + args[idx + 2:]

    # Extract --camera if present
    # Accepts a named preset (e.g. "front") or inline JSON {"position":[x,y,z],"target":[x,y,z]}
    camera: "dict | str | None" = None
    if "--camera" in args:
        idx = args.index("--camera")
        if idx + 1 < len(args):
            camera = _parse_camera(args[idx + 1])
            args = args[:idx] + args[idx + 2 :]
        else:
            args = args[:idx] + args[idx + 1 :]

    # Extract --model if present
    # Single value ("LaiArnold") or comma-separated per-subject ("LaiArnold,Hu_ISB_shoulder")
    models: "list[str] | None" = None
    if "--model" in args:
        idx = args.index("--model")
        if idx + 1 < len(args):
            models = [m.strip() for m in args[idx + 1].split(",")]
            args = args[:idx] + args[idx + 2 :]
        else:
            args = args[:idx] + args[idx + 1 :]

    port = 8765
    if "--port" in args:
        idx = args.index("--port")
        if idx + 1 < len(args):
            try:
                port = int(args[idx + 1])
                if not (1 <= port <= 65535):
                    raise ValueError("out of range")
            except ValueError:
                print("Error: --port must be an integer 1–65535", file=sys.stderr)
                sys.exit(1)
            args = args[:idx] + args[idx + 2 :]
        else:
            print("Error: --port requires a value (e.g. --port 8766)", file=sys.stderr)
            sys.exit(1)

    stream_hz: float | None = None
    if "--stream-hz" in args:
        idx = args.index("--stream-hz")
        if idx + 1 < len(args):
            try:
                stream_hz = float(args[idx + 1])
                if not (0.1 <= stream_hz <= 120.0):
                    raise ValueError("out of range")
            except ValueError:
                print("Error: --stream-hz must be a number between 0.1 and 120", file=sys.stderr)
                sys.exit(1)
            args = args[:idx] + args[idx + 2 :]
        else:
            print("Error: --stream-hz requires a value (e.g. --stream-hz 6)", file=sys.stderr)
            sys.exit(1)

    # Optional repetition counter: --rep <current> --reps <total> → shown as current/total
    rep_current: int | None = None
    rep_total: int | None = None
    if "--rep" in args:
        idx = args.index("--rep")
        if idx + 1 < len(args):
            try:
                rep_current = int(args[idx + 1])
            except ValueError:
                print("Error: --rep must be an integer (current repetition)", file=sys.stderr)
                sys.exit(1)
            args = args[:idx] + args[idx + 2 :]
        else:
            print("Error: --rep requires a value (e.g. --rep 3)", file=sys.stderr)
            sys.exit(1)
    if "--reps" in args:
        idx = args.index("--reps")
        if idx + 1 < len(args):
            try:
                rep_total = int(args[idx + 1])
            except ValueError:
                print("Error: --reps must be an integer (total repetitions)", file=sys.stderr)
                sys.exit(1)
            args = args[:idx] + args[idx + 2 :]
        else:
            print("Error: --reps requires a value (e.g. --reps 10)", file=sys.stderr)
            sys.exit(1)

    repetition: tuple[int, int] | None = None
    if rep_current is not None or rep_total is not None:
        if rep_current is None or rep_total is None:
            print("Error: both --rep (current) and --reps (total) are required together", file=sys.stderr)
            sys.exit(1)
        normalized = _normalize_repetition(rep_current, rep_total)
        if normalized is None:
            print("Error: --rep/--reps must be integers with total >= 1 and current >= 0", file=sys.stderr)
            sys.exit(1)
        repetition = normalized

    json_args = [a for a in args if a.lower().endswith(".json")]
    other_args = [a for a in args if not a.lower().endswith(".json")]

    if not json_args:
        if DEFAULT_JSON_PATH.is_file():
            json_paths = [DEFAULT_JSON_PATH.resolve()]
            print(f"No JSON file arguments provided; using default mono.json at {json_paths[0]}")
        else:
            print("Error: at least one JSON file path is required (mono.json not found)")
            sys.exit(1)
    else:
        # Support up to two subjects
        json_paths = [Path(p).resolve() for p in json_args[:2]]
    for p in json_paths:
        if not p.is_file():
            print(f"JSON file not found: {p}")
            sys.exit(1)

    # Optional speed multiplier: >1.0 = faster than recorded, <1.0 = slower
    speed = 1.0
    if other_args:
        try:
            speed = float(other_args[-1])
        except ValueError:
            print(f"Invalid speed '{other_args[-1]}', using 1.0")
            speed = 1.0

    async def handler(websocket):
        _CONNECTED_CLIENTS.add(websocket)
        print(f"Client connected from {websocket.remote_address}")
        try:
            await stream_from_json(
                websocket, json_paths, speed,
                body_style=body_style,
                subject_colors=subject_colors,
                subject_opacity=subject_opacity,
                camera=camera,
                capture_camera=capture_camera,
                models=models,
                stream_hz=stream_hz,
                repetition=repetition,
            )
        except Exception as e:
            print(f"Error during streaming: {e}")
        finally:
            _CONNECTED_CLIENTS.discard(websocket)
            print("Client disconnected")

    async def stdin_command_loop():
        """
        Read commands from stdin while the server is running.

        Commands
        --------
        notify <message>                    – info banner (use \\n for line breaks)
        notify <level> <message>            – banner with level (info/success/warning/error)
        notify <level> size=<font-size> <message> – banner with custom text size
        notify-stack <message> || <message> – stacked banners (optional level/size prefix)
        dismiss                             – dismiss all notification banners
        scores <n1> <n2> <n3> <n4> <n5> [label1 ... label5] [colors: g o r g o] [title: text]  – trial scores (g/r/o=green/red/orange)
        hidescores                          – hide the trial scores plot
        reps <current> <total>              – show repetition counter as current/total
        hidereps                            – hide the repetition counter
        hide <subject_id>                   – hide a subject
        show <subject_id>                   – show a subject
        help                                – print this list
        """
        loop = asyncio.get_event_loop()
        reader = asyncio.StreamReader()
        protocol = asyncio.StreamReaderProtocol(reader)
        try:
            await loop.connect_read_pipe(lambda: protocol, sys.stdin)
        except Exception:
            return  # stdin not a pipe (e.g. IDE terminal) — skip gracefully

        print("Interactive commands ready (type 'help' for usage).")
        while True:
            try:
                line = await reader.readline()
                if not line:
                    break
                cmd = line.decode().strip()
                if not cmd:
                    continue
                parts = cmd.split(" ", 1)
                verb = parts[0].lower()
                rest = parts[1].strip() if len(parts) > 1 else ""
                if verb == "help":
                    print(
                        "Commands:\n"
                        "  notify <message>              – info notification (use \\n for line breaks)\n"
                        "  notify <level> <message>      – notification with level (info/success/warning/error)\n"
                        "  notify <level> size=<font-size> <message> – notification with custom text size\n"
                        "  notify-stack [level] [size=<font-size>] <msg> || <msg> – stacked banners\n"
                        "  dismiss                       – dismiss all notification banners\n"
                        "  camera <preset|json>          – update primary camera\n"
                        "  panels <count> <preset> ...   – split view (1–4 panels)\n"
                        "  panels [<json array>]         – split view with JSON panel specs\n"
                        "  target <json>                 – update scene-fixed 3D target; partial updates are allowed\n"
                        "  target off                    – hide 3D target\n"
                        "  scores <n1> <n2> <n3> <n4> <n5> [label1 ... label5] [colors: g o r g o] [title: text]  – trial scores (g/r/o=green/red/orange)\n"
                        "  hidescores                   – hide trial scores plot\n"
                        "  reps <current> <total>        – show repetition counter (e.g. 3/10)\n"
                        "  hidereps                      – hide repetition counter\n"
                        "  hide <subject_id>             – hide subject\n"
                        "  show <subject_id>             – show subject\n"
                    )
                elif verb == "notify":
                    parsed = _parse_notify_command(rest)
                    if parsed:
                        level, font_size, msg_text = parsed
                        msg_text = msg_text.replace("\\n", "\n")
                        await send_notification(msg_text, level=level, font_size=font_size)
                        size_text = f" size={_normalize_notification_font_size(font_size)}" if font_size else ""
                        print(f"[notify:{level}{size_text}] {msg_text}")
                    else:
                        print("Usage: notify [level] [size=<font-size>] <message>")
                elif verb == "notify-stack":
                    if not rest or "||" not in rest:
                        print("Usage: notify-stack [level] [size=<font-size>] <message> || <message>")
                    else:
                        segments = [part.strip() for part in rest.split("||")]
                        parsed = _parse_notify_command(segments[0])
                        if not parsed:
                            print("Usage: notify-stack [level] [size=<font-size>] <message> || <message>")
                        else:
                            level, font_size, first_message = parsed
                            stack_messages = [first_message] + [part for part in segments[1:] if part]
                            await send_notification(
                                messages=stack_messages,
                                level=level,
                                font_size=font_size,
                            )
                            print(f"[notify-stack:{level}] {stack_messages}")
                elif verb == "dismiss":
                    await send_dismiss_notification()
                    print("[dismiss] notification hidden")
                elif verb == "camera":
                    parsed_camera = _parse_camera(rest)
                    if parsed_camera is None:
                        print("Usage: camera <preset|json>")
                    else:
                        await send_camera(parsed_camera)
                        print(f"[camera] {parsed_camera}")
                elif verb == "panels":
                    count, panel_specs = _parse_panels_command(rest)
                    if panel_specs is None:
                        print("Usage: panels <count> <preset|json> ...  OR  panels [<json array>]")
                    else:
                        await send_camera_panels(panel_specs, split_view_count=count)
                        print(f"[panels] count={count} specs={panel_specs}")
                elif verb == "target":
                    if rest.lower() in {"off", "hide", "false", "0"}:
                        await hide_target()
                        print("[target] hidden")
                    else:
                        try:
                            target = json.loads(rest)
                            position = (
                                target.get("position")
                                or target.get("pos")
                                or target.get("worldPosition")
                                or target.get("world_position")
                                or target.get("absolutePosition")
                                or target.get("absolute_position")
                            )
                            rotation = target.get("rotation") or target.get("rotationDegrees") or target.get("rotation_degrees")
                            if rotation is not None and (not isinstance(rotation, list) or len(rotation) < 3):
                                raise ValueError("rotation must be [x, y, z] degrees")
                            if isinstance(position, list) and len(position) >= 3:
                                await send_target(
                                    object_type=target.get("objectType") or target.get("object_type") or target.get("shape") or "sphere",
                                    size=target.get("size", 0.15),
                                    position=position,
                                    rotation=rotation,
                                    visible=target.get("visible", True),
                                    subject_id=target.get("subjectId") or target.get("subject_id"),
                                    color=target.get("color", "#ff3b30"),
                                    opacity=target.get("opacity", 0.9),
                                )
                            elif position is None:
                                await send_target_update(**target)
                            else:
                                raise ValueError("position must be [x, y, z]")
                            print(f"[target] {target}")
                        except Exception as e:
                            print('Usage: target {"objectType":"box","size":0.15,"position":[0.5,1.0,0],"rotation":[0,45,0],"color":"#2ecc71"}  OR  target {"color":"#ffcc00"}  OR  target off')
                            print(f"[target] Error: {e}")
                elif verb == "scores" and rest:
                    remainder = rest
                    title = None
                    colors = None
                    if "title:" in remainder:
                        idx = remainder.index("title:")
                        title = remainder[idx + 6:].strip()
                        remainder = remainder[:idx].strip()
                    if "colors:" in remainder:
                        idx = remainder.index("colors:")
                        raw = remainder[idx + 7:].strip()
                        remainder = remainder[:idx].strip()
                        if " " in raw:
                            colors = raw.split()[:5]
                        else:
                            colors = list(raw)[:5]
                    tokens = remainder.split()
                    if len(tokens) >= 5:
                        try:
                            scores_list = [float(x) for x in tokens[:5]]
                            labels = tokens[5:10] if len(tokens) >= 10 else None
                            await send_trial_scores(scores_list, labels=labels, title=title, colors=colors)
                            out = f"[scores] {scores_list}"
                            if labels:
                                out += f" labels={labels}"
                            if colors:
                                out += f" colors={colors}"
                            if title:
                                out += f" title={title!r}"
                            print(out)
                        except ValueError as e:
                            print(f"Usage: scores <n1> <n2> <n3> <n4> <n5> [label1 ... label5] [colors: g o r g o] [title: <text>]. Error: {e}")
                    else:
                        print("Usage: scores <n1> <n2> <n3> <n4> <n5>  [label1 label2 label3 label4 label5]  [colors: g o r g o]  [title: optional title]")
                elif verb == "hidescores":
                    await send_hide_scores()
                    print("[hidescores]")
                elif verb in ("reps", "rep", "counter"):
                    tokens = rest.replace("/", " ").split()
                    if len(tokens) >= 2:
                        try:
                            await send_repetition(tokens[0], tokens[1])
                            print(f"[reps] {int(tokens[0])}/{int(tokens[1])}")
                        except (ValueError, TypeError) as e:
                            print(f"Usage: reps <current> <total>. Error: {e}")
                    else:
                        print("Usage: reps <current> <total>  (e.g. reps 3 10 or reps 3/10)")
                elif verb == "hidereps":
                    await send_hide_repetition()
                    print("[hidereps]")
                elif verb == "hide" and rest:
                    await send_subject_visibility(rest, False)
                    print(f"[hide] {rest}")
                elif verb == "show" and rest:
                    await send_subject_visibility(rest, True)
                    print(f"[show] {rest}")
                else:
                    print(f"Unknown command '{cmd}'. Type 'help' for usage.")
            except Exception as e:
                print(f"[stdin] Error: {e}")

    print(f"Streaming from {[str(p) for p in json_paths]}")
    host = "0.0.0.0"
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            lan_ip = s.getsockname()[0]
    except Exception:
        lan_ip = "127.0.0.1"
    print(f"WebSocket server listening on ws://localhost:{port} (this machine)")
    if lan_ip != "127.0.0.1":
        print(f"  On same WiFi, use ws://{lan_ip}:{port} from another computer")
    try:
        async with websockets.serve(handler, host, port):
            await asyncio.gather(
                asyncio.Future(),  # keep server alive forever
                stdin_command_loop(),
            )
    except OSError as e:
        errno = getattr(e, "errno", None)
        winerr = getattr(e, "winerror", None)
        if (
            errno in (48, 98)
            or winerr == 10048
            or "Address already in use" in str(e)
        ):
            print(
                f"\nPort {port} is already in use (another live stream or app is bound there).\n"
                f"  • Stop the other process, e.g. macOS/Linux: lsof -i :{port}\n"
                f"  • Or use a different port, e.g. --port 8766\n",
                file=sys.stderr,
            )
            sys.exit(1)
        raise


if __name__ == "__main__":
    asyncio.run(main())
