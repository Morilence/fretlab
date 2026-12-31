"""Build FretLab's browser model from the pinned HTDemucs 6s ONNX export."""
import gzip
import json
import sys
from base64 import b64encode
from hashlib import sha256
from pathlib import Path
from subprocess import run

ROOT = Path(__file__).resolve().parents[1]
NAME = "htdemucs-6s-v1.onnx"
SOURCE = ROOT / "node_modules" / ".cache" / "fretlab" / NAME
TARGET = SOURCE.with_suffix(".browser.onnx")
ASSETS = ROOT / "public" / "models" / "htdemucs-6s-v1"
WASM = ROOT / "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm"
URL = (
    "https://huggingface.co/StemSplitio/htdemucs-6s-onnx/resolve/"
    "49df9b6989cf2150840ea65b0bef77a2e471b678/htdemucs_6s_fp16weights.onnx"
)
SOURCE_HASH = "7ce55792e2231c93fbf92de95f5fd5b3a5e6c89f7db690dfd693e8f1dce56869"
TARGET_HASH = "9dfd8f470b13797190655b5a3a6ad55e76a14bc01571d49a5a197ae1e2e66a14"


def verified(path, expected):
    if not path.is_file():
        return False
    digest = sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest() == expected


def prepare():
    if not verified(SOURCE, SOURCE_HASH):
        SOURCE.parent.mkdir(parents=True, exist_ok=True)
        run(
            ["curl", "-fsSL", "--retry", "3", "--max-time", "300", URL, "-o", str(SOURCE)],
            check=True,
        )
        if not verified(SOURCE, SOURCE_HASH):
            raise ValueError("Downloaded HTDemucs model failed SHA-256 verification")
    if verified(TARGET, TARGET_HASH):
        return

    import onnx

    model = onnx.load(str(SOURCE))
    graph = model.graph
    # Leave the unpadded real/imaginary bins and the time-domain decoder.
    # The browser runs iSTFT with fft.js, avoiding thousands of scatter nodes.
    outputs = {
        "/Reshape_4_output_0": ("spectrogram", [1, 6, 2, 2, 2048, 336]),
        "/Add_4_output_0": ("waveform", [1, 6, 2, 343980]),
    }
    needed = set(outputs)
    nodes = []
    for node in reversed(graph.node):
        if needed.intersection(node.output):
            needed.update(node.input)
            nodes.append(node)
    for node in nodes:
        for i, key in enumerate(node.output):
            if key in outputs:
                node.output[i] = outputs[key][0]

    graph.ClearField("node")
    graph.node.extend(reversed(nodes))
    weights = [weight for weight in graph.initializer if weight.name in needed]
    graph.ClearField("initializer")
    graph.initializer.extend(weights)
    graph.ClearField("output")
    for name, shape in outputs.values():
        graph.output.append(onnx.helper.make_tensor_value_info(name, onnx.TensorProto.FLOAT, shape))
    onnx.checker.check_model(model)
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    onnx.save(model, str(TARGET))
    if not verified(TARGET, TARGET_HASH):
        raise ValueError("Unexpected browser graph. Check the pinned ONNX version and outputs.")


def pack(data, start=None):
    # Pages serves gzip, upstream serves raw bytes. Both share one cache key.
    digest = sha256(data).hexdigest()
    (ASSETS / (digest[:20] + ".bin")).write_bytes(gzip.compress(data, compresslevel=5, mtime=0))
    return {"hash": digest, "size": len(data), "start": start}


def model_parts():
    source = SOURCE.read_bytes()
    target = TARGET.read_bytes()
    # The pinned export and the browser graph share two contiguous weight spans.
    # Inline only the rewritten protobuf metadata between them. Never ship a
    # range map that hasn't been compared byte-for-byte with the browser graph.
    cursor = 0
    chunk = 2 * 1024 * 1024
    for offset, start, end in [(20010, 19852, 34157663), (81355383, 34158900, 89231957)]:
        if source[offset:offset + end - start] != target[start:end]:
            raise ValueError("Upstream ONNX weights no longer match the browser graph")
        yield b64encode(gzip.compress(target[cursor:start], mtime=0)).decode("ascii")
        for i in range(start, end, chunk):
            yield pack(target[i:min(i + chunk, end)], offset + i - start)
        cursor = end
    yield b64encode(gzip.compress(target[cursor:], mtime=0)).decode("ascii")


if __name__ == "__main__":
    prepare()
    ASSETS.mkdir(parents=True, exist_ok=True)
    manifest = {"source": URL, "model": list(model_parts()), "runtime": pack(WASM.read_bytes())}
    (ASSETS / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    if "--offline" in sys.argv:
        bundle = SOURCE.parent / "HTDemucs-6s-v1.fretmodel"
        bundle.write_bytes(WASM.read_bytes() + TARGET.read_bytes())
        print(bundle)
