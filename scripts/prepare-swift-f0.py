"""Rebuild the bundled SwiftF0 model from the upstream 0.3.0 PyPI wheel."""
import sys
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile

import onnx
from onnx import TensorProto, numpy_helper

ROOT = Path(__file__).resolve().parents[1]
WHEEL_SHA256 = "d7240c7c94b1d3e8f0e0cd2701b79be89a0f23a19cd5f944895a6518ecad72f3"


def prepare(wheel):
    if sha256(wheel.read_bytes()).hexdigest() != WHEEL_SHA256:
        raise ValueError("Expected the official swift_f0-0.3.0-py3-none-any.whl")
    with ZipFile(wheel) as archive:
        model = onnx.load_from_string(archive.read("swift_f0/model.onnx"))
        license_text = archive.read("swift_f0-0.3.0.dist-info/licenses/LICENSE")

    # The WebGPU build of ORT Web lacks the FP64 Cast kernel. Only the
    # final pitch interpolation uses doubles. Leave the trained layers intact.
    graph = model.graph
    for node in graph.node:
        if node.op_type == "Cast":
            for attr in node.attribute:
                if attr.name == "to" and attr.i == TensorProto.DOUBLE:
                    attr.i = TensorProto.FLOAT
    for table in graph.initializer:
        if table.data_type == TensorProto.DOUBLE:
            values = numpy_helper.to_array(table).astype("float32")
            table.CopyFrom(numpy_helper.from_array(values, table.name))
    for value in [*graph.value_info, *graph.output]:
        if value.type.tensor_type.elem_type == TensorProto.DOUBLE:
            value.type.tensor_type.elem_type = TensorProto.FLOAT
    onnx.checker.check_model(model, full_check=True)
    onnx.save(model, ROOT / "src/swift-f0-0.3.0.onnx")
    (ROOT / "public/models/SwiftF0-LICENSE.txt").write_bytes(license_text)


if __name__ == "__main__":
    prepare(Path(sys.argv[1]))
