<p align="center"><img src="./icon.svg" width="88" alt=""></p>

<a id="dictate-together-for-deepseek-harness"></a>

# 一起听写 · Dictate Together

Dictate in DeepSeek Harness (DSH) and see the transcript appear locally. When you stop, the model you approve refines the draft. You decide when to send it.

**Dictation cleanup** defaults to the DSH auxiliary model. Choose the primary model or a specific model under **Plugins → Dictate Together → Settings**. Check the recipient before recording: it may differ from your chat provider. Changes to cleanup settings during recording apply to the next recording.

[Try Together](https://github.com/ChosenEcho/try-together) · [Data and privacy (中文)](https://github.com/ChosenEcho/try-together/blob/main/document/privacy.md) · [FAQ](#faq) · [Report an issue](https://github.com/ChosenEcho/try-together/issues/new/choose) · [简体中文](README.md)

## Try it once

1. Click the microphone in the conversation input box. On first use, download [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en) (about **615 MB**). If you see **Download and enable refinement**, check which provider and model will receive your text. After verification, click again and grant microphone access when prompted.
2. Say “Use Python… actually, let's use Rust. Don't change any files yet.” Pause and watch the translucent text stay in the draft.
3. Click again or press `Enter` in the input box to stop. One possible refined draft is “Let's use Rust. Don't change any files yet.” When the text returns to its normal color, review and send it yourself.

[Book club demo in Chinese](https://github.com/ChosenEcho/try-together/blob/main/document/showcase/README.md#一起听写) · [Download the 21-second demo](https://raw.githubusercontent.com/ChosenEcho/try-together/main/document/showcase/voice.mp4)　Synthetic speech, local ASR and scripted replies.

[![Live transcription in the composer](https://raw.githubusercontent.com/ChosenEcho/try-together/main/document/showcase/voice-text.png)](https://github.com/ChosenEcho/try-together/blob/main/document/showcase/README.md#一起听写)

<a id="installation"></a>

## Install and upgrade

[Ask AI to install this plugin (中文)](https://github.com/ChosenEcho/try-together/blob/main/document/install-ai.md)

This branch builds on Dictate Together `0.6.0` and targets DeepSeek Harness `0.4.1-alpha.1` (Cordis `4.3.1-alpha.1`) on **Windows x64**. This update is unreleased. See the [package manifest](package.json) for compatibility. Installing dependencies and downloading the speech model require internet access.

**Upgrade notice** — The microphone stays on when you switch conversations or minimize the window. Click **Stop** before leaving if you want to end recording. Check the cleanup provider and model before your first recording after the upgrade.

- **Same package name** — Update the plugin, fully quit DSH and restart it. When upgrading from 0.4.1 or earlier, you may need one more download if DSH removes the old package first. You can [back up the model](#back-up-the-model) beforehand.
- **Moving from Local Dictation** — The package name changed in 0.3.0. The old package `dsh-local-dictation` won't update automatically. Back up the model, disable and uninstall the old package, restart DSH, install the new package and restart again. **Never install both together.** Keep the same DSH profile and site storage to reuse valid approvals and your `dictation.toggle` key binding.

<a id="usage"></a>

## How to use it

Choose a polish level under **Plugins → Dictate Together → Settings**. Light fixes punctuation and obvious mistakes while preserving your phrasing. Medium (default) removes fillers and repetitions and smooths out sentences. Heavy groups related ideas and revises paragraphs while retaining meaning and detail. Your choice is saved locally for your next recording. After you stop, the plugin cleans up the transcript once and leaves it for you to review and send.

| Action | What happens |
| --- | --- |
| Click the microphone or press `Ctrl+M` (or your DSH shortcut) | Start at the cursor. The first words replace selected single-line plain text |
| Pause, correct yourself, and keep speaking | Local transcription continues. Pauses never trigger refinement |
| Click again, press `Ctrl+M`, or press `Enter` in the input box | The microphone closes. X-ASR finishes the last words, then the model refines the text at most once. After two seconds of refinement, choose **Use transcript** to ignore any later result |
| Press `Esc` before the draft is final | Remove only text the plugin can safely identify from this round and restore the original selection where possible. Manual edits stop automatic updates |

If refinement changed the text, choose **Restore transcript** or press `Ctrl+Z` once in the draft to restore this round's full transcript. Recovery ends when you edit, send, change conversations, start another round, or revise with the separately installed Clarify Together plugin.

### Background dictation

Once you start dictation in conversation A, the microphone will stay on when you switch apps, minimize the window, or open conversation B. **All dictated text goes to A’s draft. Nothing is sent as a chat message automatically.** If you want recording to end before you leave, click **Stop** first. Switching models or changing cleanup settings in B does not stop A’s recording or redirect this round to B’s model or another model. If A’s original primary model or the approved cleanup recipient can no longer be verified, only the on-device transcript is kept. Cleanup still uses the recipient approved when A started.

You can type and press `Enter` to send messages in B as usual. Click **Stop** where the microphone normally appears or use your dictation shortcut to stop recording for A. Return to A to see the transcript or refined text. If the draft or its attachments have changed, your edits are kept and this round's unwritten text does not overwrite them. Reloading the page or quitting DSH turns off the microphone and discards any text not yet written to the draft.

<a id="privacy-and-offline-use"></a>

## Data and privacy

- **Audio stays on your device.** The plugin saves no recordings and logs neither transcripts nor context. DSH manages the draft.
- **Cloud refinement sends text.** With your approval, once you stop and transcription finishes, the cleanup recipient approved for the starting conversation (provider and model) receives the full transcript, an editing prompt and context. Context comes from the draft around the cursor and recent visible exchanges in the original conversation at the start of dictation, up to 800 UTF-16 code units combined. Switching conversations does not add context from another conversation or redirect this round to another model. Remote providers may charge for usage. Even before you send the chat message, `Esc`, **Use transcript** and **Restore transcript** cannot retract text already sent to the model.
- **Microphone permission and refinement approval are separate.** The plugin remembers each approved provider and model pair in DSH site storage (`localStorage`) across conversations and restarts. New pairs require approval. If storage is unavailable, approval lasts only for this run. When combined with a download, approval is saved only after verification succeeds.

<a id="model-and-resources"></a>

### Back up the model

1. Finish dictation or cancel the download and fully quit DSH. From 0.4.2, the default is `$DSH_HOME/voice-input-together/models/X-ASR-zh-en/160ms/` (`DSH_HOME` defaults to `~/.dsh`). Earlier versions used `models/X-ASR-zh-en/160ms/` inside the plugin. An existing `DSH_DICTATION_MODELS` setting takes precedence.
2. Copy existing files, including partial downloads (`.part`), to a writable directory outside the plugin folder such as `D:\DSHModels\160ms`. A complete model contains `encoder-160ms.onnx`, `decoder-160ms.onnx`, `joiner-160ms.onnx` and `tokens.txt`.
3. For a custom location, set the Windows user environment variable `DSH_DICTATION_MODELS` to the directory directly containing those files, then start DSH. This skips automatic migration.

## Uninstall and roll back

**[Back up the model](#back-up-the-model) before uninstalling.** Reopen DSH, disable and uninstall the plugin, then restart DSH. To return to Local Dictation, install [0.2.3](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.2.3) after removing the new package and restarting. Restart again after installation.

The separate cache and site approvals may remain. If you no longer need the model, check that no other installation uses the directory before removing the model files, partial downloads and custom environment variable. Keep personal settings and unrelated site data.

## FAQ

**Why did I get only a transcript? Can I work offline?**

Once downloaded, the speech model works offline. If no cleanup route is available at the start, this round stays local and the plugin won't submit it later. A timeout or incomplete response leaves the transcript intact without switching services. For offline refinement, first select a model that runs locally without internet access under Plugins → Dictate Together → Settings.

**Why am I prompted to download again after an update?**

At startup the plugin copies any valid model files still in the old location. If DSH removed the old package first, restore your backup to the default model directory or download once more. Future updates reuse the separate copy.

**Why is memory in use before I turn on the microphone?**

DSH preloads X-ASR at startup once the model is ready. It runs on the CPU with FP32 weights and stays in memory. Preloading never opens the microphone. Disable the plugin or fully quit DSH to release the model.

**Does switching the interface language change speech recognition?**

Recognition supports Mandarin, English and a mix of both. Refinement preserves the spoken language. The interface follows DSH and supports Chinese, English, Japanese, Spanish, French, German, Russian and Portuguese. Switching languages won't restart dictation.

When [reporting an issue](https://github.com/ChosenEcho/try-together/issues/new/choose), include the plugin and DSH versions, the step that failed, the error message and reproduction steps. Use invented examples and omit recordings, actual drafts, conversations and credentials.

<a id="build-from-source"></a>

## Development and maintenance

[Documentation index](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/README.md) · [Requirements](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/PRD.md) · [UI and interactions](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/UI.md) · [Architecture](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/ARCHITECTURE.md) · [Troubleshooting](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/MAINTENANCE.md) · [Changelog](CHANGELOG.md) · [Latest release](https://github.com/ChosenEcho/dsh-local-dictation/releases/latest)

The repository and release package include prebuilt files. For development, use Node.js 24 and npm on Windows x64 and run these commands from the repository root.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
```

Run `npm.cmd run regression` from the Git worktree root with Python 3.12 and PyYAML. See the [testing guide](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/testing.md). Local recognition tests (`npm.cmd run test:asr`) also require a downloaded model and a test recording. Neither is distributed in the repository.

A third-party plugin maintained by ChosenEcho · [MITNC-1.1 (No Capture)](LICENSE) · [Model and dependency notices](THIRD-PARTY-NOTICES.md)
