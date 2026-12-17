# Research source overview

**Euler's Mind** is a student-team SAT mathematics practice prototype for Raspberry Pi. This repository contains the **pre-exhibition application code with the separately supplied accessibility/camera update applied**. The included `models/det.onnx` and `models/rec.onnx` are the bundled baseline PaddleOCR models, **not** the team's fine-tuned UniMERNet Small checkpoint.

The team's **final post-fine-tuning model/deployment archive** is stored separately because it is large (about 812 MB): [UniMERNet Raspberry Pi package](https://drive.google.com/file/d/1on9ViQWyTl2F1TOC0ly-31rRwNwHViqG/view?usp=drivesdk). Access to that archive depends on its owner-controlled Google Drive permissions. The archive has not been independently inspected as part of this public-source packaging.

The reported **405/450 normalized recognition result** comes from selected project evaluations described in the accompanying poster. The five local code tests do **not** independently reproduce training, benchmark accuracy, camera behavior, or full deployment performance. Training code and fine-tuned weights are not present in this repository.

The interface update includes font scaling, a camera countdown, recognition confirmation, and optional device/practice metrics. These are local UI features, not additional model-training results.

**Privacy and credit:** The team's private cloud endpoint and credentials are excluded from this public source snapshot. Data-sync remains optional and requires a separately authorized service. No project-wide redistribution license is granted here. Bundled third-party files retain their own licenses and attribution.

---

# Euler’s Mind · SAT Math Tutor for Raspberry Pi

A desktop edition of the SAT Math Tutor. Python opens a GTK window, and the system WebKit engine displays the workbook, including College Board equations and diagrams. The interface loads from the Pi. A native ONNX Runtime worker reads photographs in the background. The two bundled models load on the first scan and stay in memory until you close the app.

## Install from source

Use **64-bit Raspberry Pi OS Bookworm or Trixie with Desktop**, a display, and an internet connection for installation. The installer targets arm64. To check, run `dpkg --print-architecture`.

Download the ZIP into Downloads on your Pi. In a terminal in your desktop session, run the following as your normal user.

```bash
cd ~/Downloads
unzip sat-tutor-pi.zip -d ~
cd ~/sat-tutor-pi
bash install.sh
bash run.sh
```

The installer uses sudo for the Raspberry Pi OS packages, creates a Python virtual environment in the project, and adds **SAT Math Tutor** to the Education menu for your desktop account. Keep the extracted folder in its installed location. On subsequent starts, use the menu or run `bash ~/sat-tutor-pi/run.sh`.

## First practice session

1. Choose **Start Practice** and select a domain. Each of the four domains offers two practice sets of 25, drawn from 50 official question references per domain. Each new question and its explanation download from College Board and are cached on the Pi. For an offline first run, choose **Open original workbook**, which includes ten original Algebra questions.
2. Solve the problem on paper. Put the final number, horizontal fraction such as `-3/2`, or answer letter on the last line. Choose **Scan My Answer**, position your paper, and click **Take photo**. The app tries a Pi camera first, then connected USB webcams. **Choose photo** also accepts an existing image.
3. The reader checks the last line using two crops. When the readings agree and pass the confidence checks, the tutor grades the answer against the key. An unclear photo prompts a retake and earns no recorded attempt. Use a close, well-lit image with one answer per line. The feedback screen shows what the reader saw.
4. Correct practice attempts earn one point. Open **Progress → Try Again** to revisit missed questions. The question timer changes color after one minute. Open **Settings** to choose light, dark, or system appearance.

**Math tests** contains three fixed-form math mocks assembled from official question-bank items. Each has two 22-question modules. Each module downloads before its 35-minute clock starts. Students answer directly beside the question. Closing the window during an active module leaves its deadline running. Scores are raw totals out of 44.

## Data and connectivity

Photo grading runs locally without an API key. New official content requires access to the College Board question-bank service. The app stores downloaded question text, answers, and explanations in `~/.cache/sat-math-tutor/questions/`. A publisher-hosted external illustration can still require connectivity. Photographs are used for the current attempt and discarded. The SQLite journal holds the submitted answer, topic, result, time and submission ID. A paired Pi sends these records and completed mock scores to the owner’s private cloud database. Cloud submissions exclude photos. The desktop user’s progress and theme live under `~/.local/share/sat-math-tutor/`. These directories follow XDG settings when customized. The desktop edition starts with its own progress history.

## Pair the Pi with the private cloud API

Install the app first, then run these commands from the Pi’s normal desktop account.

```bash
cd ~/sat-tutor-pi
python3 configure_cloud.py
```

1. Under **Connect your Raspberry Pi** on the private dashboard, sign in using the project owner’s account and select the public file `~/Downloads/euler-pi-request.pem`. You can open the dashboard on another computer and copy the public request and encrypted reply using USB.
2. Click **Authorize this Pi**. Save the encrypted reply as `~/Downloads/euler-pair.json` on the Pi that made the request.
3. Run `python3 configure_cloud.py` again. It verifies the live database and stores the credential in a file readable by the current OS user. Only this Pi’s private key can open the reply.
4. Open **Settings → Cloud submissions → Refresh status**. Pending submissions upload in the background while the tutor is running. The owner can review the latest 100 receipts in the dashboard. A device label identifies the desktop profile. Each completed mock has a score record and individual question records.

Dashboard: a private service owned by the project team. This public source archive does not disclose its URL. Before cloud pairing, set `EULER_CLOUD_ORIGIN` to your own authorized deployment endpoint; do not use the team's private service.

For an offline demo, first open an official question while online. Disconnect Wi-Fi, submit an answer, and note its pending count. Close and reopen the app, restore Wi-Fi, then refresh status after the background retry. The server acknowledges the device and submission ID after a database transaction. A retry preserves the ID. A conflicting payload receives HTTP 409. The dashboard includes a synthetic demo record labeled **API verification**.

The SQLite file is `~/.local/share/sat-math-tutor/submissions.sqlite3`. Existing practice attempts are imported on first launch. The sync client sends JSON to `POST /v1/submissions` over HTTPS. Unpaired devices continue storing results locally. The hosted Worker and database schema are included in `cloud/`. Device credentials use the private Site’s service access. Rotate that credential and update the pairing secret if a paired Pi is lost, then pair trusted devices again.

## Evaluation hardware and AI

The included PaddleOCR reader works immediately. To use the poster’s research setup, copy `evaluation.example.json` to `~/.config/sat-math-tutor/evaluation.json` and set the relevant fields. Restart the app after changing the reader.

- **UniMERNet Small.** Install the official UniMERNet Python package and its compatible PyTorch dependencies into the app’s Python environment. Point `unimer_config` at the team’s inference YAML. Use absolute paths in that YAML for the Small architecture directory, tokenizer and fine-tuned checkpoint. The app uses the upstream formula-image processor and model generation method to transcribe a cropped handwritten expression. Photograph one final expression per frame. An unsupported expression prompts a retake. The team’s checkpoint and training data are separate inputs.
- **Qwen2.5-Math-7B-Instruct.** On a machine sized for the 7B model, for example a GPU workstation with vLLM installed, use `vllm serve Qwen/Qwen2.5-Math-7B-Instruct --host 127.0.0.1 --port 8000`. Forward the port from the Pi with `ssh -N -L 8000:127.0.0.1:8000 USER@WORKSTATION`, substituting the actual login and hostname. Set `qwen_chat_url` to `http://127.0.0.1:8000/v1/chat/completions`. An HTTPS service serving that exact model is also supported. If needed, set `EULER_QWEN_KEY` in the environment of the app. Incorrect practice submissions display the verified explanation immediately and append a generated explanation when the model responds. Only textual question context, the answer, and the verified solution are sent to that service.
- **HC-SR04.** Set `sensor` to an object with integer `trigger_bcm` and `echo_bcm` values matching the actual wiring. Use the poster’s voltage divider on the 5 V Echo output before connecting it to a 3.3 V GPIO input. Use **Scan My Answer → Measure paper distance** to read centimeters.
- **Measurement.** Recent practice attempts show time spent and grading time. Grading time ends before the SQLite save and feedback rendering. For photos it includes recognition. Settings shows system RAM usage, non-loopback network byte counters since boot, and pending answer payload bytes. These counters include other device traffic. Re-measure accuracy, memory and end-to-end response time on the evaluation Pi with the actual checkpoints.

UniMERNet implementation: https://github.com/opendatalab/UniMERNet

Qwen model: https://huggingface.co/Qwen/Qwen2.5-Math-7B-Instruct

Run `python3 -m unittest discover -s tests -v` from the app folder to repeat the three local sync trials. They simulate 10, 20 and 30 offline submissions, a restart, a lost receipt, a mismatched receipt and recovery. The test uses synthetic records and a local HTTP receiver.

## Source map

| File | Purpose |
| --- | --- |
| `main.py` | GTK application, embedded workbook window and user profile |
| `server.py` | Loopback-only service, publisher downloads, disk cache and background jobs |
| `camera.py` | Pi camera capture and USB webcam fallback |
| `reader.py` | Native text detection and recognition |
| `models/` | Bundled PaddleOCR models, alphabet, attribution and license |
| `ui/app.js`, `ui/photo-answer.mjs` | Practice screens, confidence checks and grading |
| `ui/math-mock.mjs` | Timed math modules, autosave and scoring |
| `ui/official-catalog.json`, `ui/math-mocks.json` | Publisher item references and mock manifests |
| `install.sh`, `requirements.txt`, `run.sh` | Setup, Python dependencies and launch |

## Checking the installation

Open the original workbook, solve the first question and photograph a clear **7**. A successful scan shows **Correct** and awards one point. Repeat with **9** to see the encouragement message and the question in Try Again. A blank page should prompt a retake. Close and reopen the app to check that the point persists.

If a camera fails, run `rpicam-hello --list-cameras` to check the Pi camera. For USB cameras, confirm that a connected camera appears under `/dev/video*` and that your desktop account can access it. Close other camera apps before taking a picture. Choosing a file lets you check the reader independently of the camera.

If the desktop app cannot start, launch it with `bash run.sh` from its folder to see diagnostics. The workbook uses local port 42871 so progress has a stable origin between launches. Only the local window needs access. The first scan takes longer because it initializes the models. Actual photo latency depends on the Pi model, available RAM and image content.

Official item source: https://satsuitequestionbank.collegeboard.org/