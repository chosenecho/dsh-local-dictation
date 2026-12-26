# <img src="./icon.svg" width="36" height="36" alt=""> Dictate Together for DeepSeek Harness

[简体中文](README.md) · [Latest release](https://github.com/chosenecho/dsh-local-dictation/releases/latest) · [Changelog](CHANGELOG.md) · [Report an issue](https://github.com/chosenecho/dsh-local-dictation/issues)

Press `Ctrl+M` in a DeepSeek Harness (DSH) conversation to start dictating. X-ASR transcribes speech on your device as you talk. Pause, correct yourself, and keep going. **Only after you stop does the current conversation model edit the full transcript.** You can revise the draft before sending it. The plugin never sends messages automatically.

The current source supports DeepSeek Harness Desktop `0.3.0-rc.1` through `0.3.0-rc.5` on **Windows x64**. Tested on `0.3.0-rc.4`. Dictate in Mandarin, English, or a mix of both.

**Interface language** follows your DSH settings. The controls are available in Chinese, English, Japanese, Spanish, French, German, Russian, and Portuguese. You can switch languages without restarting dictation. Editing preserves the language you spoke.

**Project docs (in Chinese)** · [Documentation index](docs/README.md) · [Product requirements](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/PRD.md) · [UI and interactions](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/UI.md) · [Architecture and decisions](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/ARCHITECTURE.md) · [Development and troubleshooting](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/MAINTENANCE.md)

## Installation

**Dictate Together uses `dsh-voice-input-together` starting with 0.3.0.** Local Dictation (`dsh-local-dictation`) will not upgrade automatically. Do not install both packages.

- **Published version** — Find Dictate Together in the [Try Together index](https://chosenecho.github.io/dsh-plugin-index/index.json) and verify `ChosenEcho/dsh-local-dictation`, or use the pinned Git URL below. Choose one method.
- **Migration and rollback** — Back up the model files and partial downloads (`.part`) outside the plugin folder before removal. Configure the shared model directory described below. Disable and uninstall the old one, restart DSH, then install the new package. To roll back, disable and uninstall the new package first and reinstall [version 0.2.3](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.2.3). Keep the same DSH profile and site storage to reuse approvals and the `dictation.toggle` shortcut binding.

```text
git+https://github.com/ChosenEcho/dsh-local-dictation.git#v0.3.0
```

**On first use**, click the microphone and follow the prompt to download [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en) (about **615 MB**). Once verification finishes, click the microphone again and grant microphone access when prompted. Installing dependencies and downloading the model require an internet connection. Transcription works offline after setup.

## Usage

Dictation follows one flow. Stop to refine the transcript. Use the shortcut configured in DSH. Approve each provider and model once, optionally during download. Verification never starts recording. Approval survives restarts and switching conversations or models. If local storage fails, a notice explains that approval lasts only for this run.

After two seconds of refinement, choose **Use transcript** to stop waiting. If refinement changed the text, choose **Restore transcript** or press `Ctrl+Z` once in the draft to restore just the dictated passage. Editing, sending, changing conversations or starting again ends recovery. You can independently invoke Clarify Together after dictation finishes. Its edits invalidate the previous recovery.

| Action | What happens in the input box |
| --- | --- |
| Click the microphone or press `Ctrl+M` | Dictation starts at the cursor. If you selected plain text on one line, the first words replace that selection |
| Speak, pause, or correct yourself | The transcript updates in place. All dictated text stays translucent. Pauses do not trigger editing |
| Click again, press `Ctrl+M`, or press `Enter` | The microphone turns off. X-ASR finishes the last words, then the model edits the draft once. When the text returns to its normal color, review and send it yourself |
| Press `Esc` while recording or editing | Cancel dictation. The plugin removes only text it can safely identify as part of this dictation and preserves your manual edits |

**You say** “Use Python… actually, let's use Rust. Don't change any files yet.”

**One possible draft** “Let's use Rust. Don't change any files yet.”

## Privacy and offline use

- **Audio stays on your device.** The plugin does not save recordings or log transcripts or context. DSH manages the draft as usual.
- **If you use a remote conversation model, it receives the full transcript, an editing prompt, and relevant context after you stop.** Usage charges may apply. Context includes recent visible messages in the current conversation and draft text around the cursor, up to 800 UTF-16 code units in total. Canceling cannot retract text already sent.
- **To work fully offline**, download the speech model in advance and select a conversation model that runs offline. If the model is unavailable, times out, or returns an incomplete response, the plugin keeps the original transcript without switching services.

## Model and resources

The plugin runs the original FP32 weights on the CPU. Once installed, X-ASR loads in the background when DSH starts and stays in memory. Preloading never activates the microphone. Disable the plugin or fully exit DSH to release the model.

The default model directory is `models/X-ASR-zh-en/160ms` inside the plugin folder. To reuse the model across versions, set `DSH_DICTATION_MODELS` to a writable directory containing the four model files before launching DSH.

## Build from source

The Git repository and release package include prebuilt files. You can skip this section if you only want to install the plugin. For development, use Node.js 24 and npm on Windows x64 and run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
```

Run `npm.cmd run regression` in a Git checkout for the full L0–L2 suite. It requires Python 3.12 and PyYAML. See the [testing guide](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/testing.md).

The local integration tests (`npm.cmd run test:asr`) also require the downloaded model and a test recording. The repository includes neither weights nor recordings.

---

A third-party plugin maintained by ChosenEcho · [MIT license](LICENSE) · [Model and dependency notices](THIRD-PARTY-NOTICES.md)
