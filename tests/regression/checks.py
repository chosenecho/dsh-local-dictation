"""Build and package invariants independent of a running DSH instance."""
import hashlib
import json
import re

import yaml


OUTPUTS = ("client.js", "index.mjs")


def catalog(value, path=""):
    if isinstance(value, dict):
        return {key: item for k, v in value.items()
                for key, item in catalog(v, f"{path}.{k}").items()}
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Missing translation at {path}")
    return {path: sorted(re.findall(r"\{[\w.]+\}", value))}


def artifacts(work):
    return {name: hashlib.sha256((work / name).read_bytes()).hexdigest()
            for name in OUTPUTS if (work / name).is_file()}


def verify_package(source, installed):
    pkg = json.loads((installed / "package.json").read_bytes())
    identity = pkg["name"]
    patch = pkg["dsh"]["bundle"]["patch"]
    entries = [entry for group in yaml.safe_load((installed / patch).read_bytes())
               for entry in group.get("insert", [])]
    if entries[:1] != [{"id": identity, "name": identity}]:
        raise ValueError("Invalid Cordis registration")
    slots = [entry for entry in entries[1:] if entry.get("name") == "@deepseek-ai/dsh-auxiliary-model/slot"]
    if [entry.get("id") for entry in slots] != ["auxiliary-model-together-dictation-cleanup"]:
        raise ValueError("Invalid auxiliary task preference row")
    if len(entries) != 1 + len(slots):
        raise ValueError("Unexpected Cordis registration")
    if pkg["engines"]["dsh"] != "0.4.1-alpha.1":
        raise ValueError("Review host compatibility")
    for kind in ("devDependencies", "peerDependencies"):
        for name in ("@deepseek-ai/dsh-auxiliary-model", "@deepseek-ai/dsh-llm", "@deepseek-ai/dsh-typert-protocol"):
            if pkg[kind][name] != "0.4.1-alpha.1":
                raise ValueError("Review Alpha package range")
    client = pkg["dsh"]["client"]
    if client["platform"] != "web" or not client["immediately"]:
        raise ValueError("Invalid client entry")
    if client["inject"] != ["@deepseek-ai/dsh-client-ui-conversation"]:
        raise ValueError("Missing composer injection")
    exports = pkg["exports"]
    if exports["."] != "./" + OUTPUTS[1] or exports["./client"] != "./client.js":
        raise ValueError("Unexpected entry points")
    required_files = {"icon.svg", "README.md", "README.en.md", "LICENSE", "CHANGELOG.md"}
    required_files.update({"host/worker.mjs", "host/asr.mjs", "host/model.json", "host/resident.mjs", "THIRD-PARTY-NOTICES.md"})
    for target in [*exports.values(), patch, *pkg["files"], *sorted(required_files)]:
        originals = [p for p in source.glob(target) if p.is_file()]
        if not originals:
            raise ValueError(f"No source for {target}")
        for path in originals:
            rel = path.relative_to(source)
            if (installed / rel).read_bytes() != path.read_bytes():
                raise ValueError(f"Packaged file differs: {rel}")
    for path in installed.rglob("*"):
        rel = path.relative_to(installed)
        if rel.parts[0] in {"tests", "models", "research", ".github", ".regression", "node_modules"} or (
                path.name.startswith(".env") or path.suffix in {".onnx", ".wav", ".key", ".pem"}):
            raise ValueError(f"Unexpected packaged file: {rel}")
    langs = {p.stem: catalog(json.loads(p.read_bytes())) for p in (installed / "locale").glob("*.json")}
    if set(langs) != set("zh en ja es fr de ru pt".split()) or any(
            meta != langs["en"] or not {".meta.title", ".meta.description"} <= meta.keys()
            for meta in langs.values()):
        raise ValueError("Locale keys or placeholders differ")
