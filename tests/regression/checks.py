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
    if [(entry["id"], entry["name"]) for entry in entries] != [(identity, identity)]:
        raise ValueError("Invalid Cordis registration")
    hosts = "0.4.0-alpha.2 || 0.4.0-rc.1"
    build_host = "0.4.0-rc.1"
    if pkg["engines"]["dsh"] != hosts:
        raise ValueError("Review host compatibility")
    lock = json.loads((source / "package-lock.json").read_bytes())["packages"]
    for dep in ("@deepseek-ai/dsh-typert-protocol", "@deepseek-ai/dsh-llm"):
        for group, expected in (("peerDependencies", hosts), ("devDependencies", build_host)):
            if pkg[group][dep] != expected or lock[""][group][dep] != pkg[group][dep]:
                raise ValueError(f"Host dependency mismatch in {group}: {dep}")
        if lock["node_modules/" + dep]["version"] != build_host:
            raise ValueError(f"Wrong locked host package: {dep}")
    client = pkg["dsh"]["client"]
    if client["platform"] != "web" or not client["immediately"] or (
            "@deepseek-ai/dsh-client-ui-conversation" not in client["inject"]):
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
