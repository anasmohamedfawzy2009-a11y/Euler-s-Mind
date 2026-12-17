# Research interpretation and source scope

The source tree is a snapshot of the pre-exhibition Raspberry Pi SAT Math tutor with an accessibility/camera update integrated. The team's fine-tuned UniMERNet Small training notebook, calibration datasets, and large checkpoint are not bundled with this repository. The ZIP linked from the main README is an **external owner-hosted artifact**, not a GitHub release.

The app includes an ONNX Runtime reader backed by two small bundled third-party PaddleOCR models, as well as an **optional UniMERNet integration bridge** that requires additional model files and configuration. Do not mistake the bundled OCR baseline for the team's fine-tuned recognition checkpoint.

The project poster reports 405 correct recognized expressions out of 450 selected evaluation expressions after normalization. This is not a new independent replication. The local tests in `tests/` check code behavior such as formula parsing and synthetic offline synchronization; they do not validate the stated computer vision accuracy or Raspberry Pi hardware performance.

Cloud pairing is intentionally disconnected from the team's private endpoint in this published source snapshot. Configure your own authorized backend with `EULER_CLOUD_ORIGIN` if you intend to use it. Do not publish actual credentials or submissions.

The repository does not claim the official SAT practice items as original work. Where used, question-bank references point to their source. Check publisher terms before reuse.