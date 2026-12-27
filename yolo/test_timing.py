"""Exercise the endpoint with fake inference, without loading model weights."""
import ast
import asyncio
from pathlib import Path
from types import SimpleNamespace
import unittest


class TimingTest(unittest.TestCase):
    def endpoint(self, decode=True, fail=False):
        tree = ast.parse(Path(__file__).with_name("yolo_server.py").read_text())
        endpoint = next(node for node in tree.body if isinstance(node, ast.AsyncFunctionDef) and node.name == "detect_image")
        endpoint.decorator_list = []
        endpoint.args.args[0].annotation = None
        endpoint.args.defaults = []
        ticks = iter([1, 1.01, 1.10, 1.20])

        def model(*args, **kwargs):
            if fail:
                raise RuntimeError("inference failed")
            return [SimpleNamespace(boxes=[], speed={"preprocess": 2, "inference": 7, "postprocess": 1})]

        namespace = dict(
            perf_counter=lambda: next(ticks), MODEL_IMGSZ=320, model=model,
            np=SimpleNamespace(frombuffer=lambda *args: b"image", uint8=None),
            cv2=SimpleNamespace(imdecode=lambda *args: object() if decode else None, IMREAD_COLOR=1),
        )
        exec(compile(ast.Module(body=[endpoint], type_ignores=[]), "yolo_server.py", "exec"), namespace)
        return namespace["detect_image"]

    def run_endpoint(self, **kwargs):
        async def read():
            return b"image"
        return asyncio.run(self.endpoint(**kwargs)(SimpleNamespace(read=read)))

    def test_success_reports_model_substeps(self):
        response = self.run_endpoint()
        self.assertEqual(response["detections"], [])
        self.assertEqual(response["timing"]["inferenceMs"], 7)
        self.assertEqual(response["timing"]["preprocessMs"], 2)
        self.assertEqual(response["timing"]["postprocessMs"], 1)
        self.assertAlmostEqual(response["timing"]["decodeMs"], 10)
        self.assertGreater(response["timing"]["serverMs"], 7)

    def test_decode_failure_keeps_elapsed_time(self):
        response = self.run_endpoint(decode=False)
        self.assertIn("error", response)
        self.assertIn("decodeMs", response["timing"])
        self.assertNotIn("inferenceMs", response["timing"])

    def test_model_failure_keeps_known_times(self):
        response = self.run_endpoint(fail=True)
        self.assertEqual(response["error"], "inference failed")
        self.assertIn("serverMs", response["timing"])
        self.assertNotIn("inferenceMs", response["timing"])


if __name__ == "__main__":
    unittest.main()
