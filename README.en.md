<p align="center"><img src="./icon.svg" width="88" alt=""></p>

<a id="dictate-together-for-deepseek-harness"></a>

# 一起听写 · Dictate Together

Dictate in DeepSeek Harness (DSH), see the transcript appear locally, and let your conversation model refine it when you stop. You decide when to send the draft.

[Try Together](https://github.com/ChosenEcho/try-together) · [Installation guide (中文)](https://github.com/ChosenEcho/try-together/blob/main/document/install.md) · [Data and privacy (中文)](https://github.com/ChosenEcho/try-together/blob/main/document/privacy.md) · [FAQ](#faq) · [Report an issue](https://github.com/ChosenEcho/try-together/issues/new/choose) · [简体中文](README.md)

## Try it once

1. Click the microphone in the conversation input box. On first use, download [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en) (about **615 MB**). If you see **Download and enable refinement**, check which provider and model will receive your text. After verification, click again and grant microphone access when prompted.
2. Say “Use Python… actually, let's use Rust. Don't change any files yet.” Pause and watch the translucent text stay in the draft.
3. Click again or press `Enter` in the input box to stop. One possible refined draft is “Let's use Rust. Don't change any files yet.” When the text returns to its normal color, review and send it yourself.

[Book club demo in Chinese](https://github.com/ChosenEcho/try-together/blob/main/document/showcase/README.md#一起听写) · [Download the 21-second demo](https://raw.githubusercontent.com/ChosenEcho/try-together/main/document/showcase/voice.mp4)　Synthetic speech, local ASR and scripted replies.

[![Live transcription in the composer](https://raw.githubusercontent.com/ChosenEcho/try-together/main/document/showcase/voice-text.png)](https://github.com/ChosenEcho/try-together/blob/main/document/showcase/README.md#一起听写)

<a id="installation"></a>

## Install and upgrade

[Copy index URL](https://chosenecho.github.io/try-together-index/) · [AI installation guide (中文)](https://github.com/ChosenEcho/try-together/blob/main/document/install-ai.md)

Supports DeepSeek Harness Desktop `0.3.0-rc.1` through `0.3.0-rc.5` on **Windows x64**. Tested on `0.3.0-rc.4`. Installing dependencies and downloading the speech model require internet access.

- **First install** — Under **Plugins → Experimental plugins**, enable **Custom plugin indexes**. Add the Try Together source [https://chosenecho.github.io/try-together-index/index.json](https://chosenecho.github.io/try-together-index/index.json) in DSH. Search for Dictate Together and check the package name `dsh-voice-input-together` and repository `ChosenEcho/dsh-local-dictation`. Install and restart DSH.
- **Same package name** — [Back up the model](#back-up-the-model), update the existing package from the same source, then fully quit and restart DSH.
- **Moving from Local Dictation** — The package name changed in 0.3.0. The old package `dsh-local-dictation` won't update automatically. Back up the model, disable and uninstall the old package, restart DSH, install the new package and restart again. **Never install both together.** Keep the same DSH profile and site storage to reuse valid approvals and your `dictation.toggle` key binding.

To pin version 0.3.1, use this address instead of installing from the index.

```text
git+https://github.com/ChosenEcho/dsh-local-dictation.git#v0.3.1
```

<a id="usage"></a>

## How to use it

| Action | What happens |
| --- | --- |
| Click the microphone or press `Ctrl+M` (or your DSH shortcut) | Start at the cursor. The first words replace selected single-line plain text |
| Pause, correct yourself, and keep speaking | Local transcription continues. Pauses never trigger refinement |
| Click again, press `Ctrl+M`, or press `Enter` in the input box | The microphone closes. X-ASR finishes the last words, then the model refines the text at most once. After two seconds of refinement, choose **Use transcript** to ignore any later result |
| Press `Esc` before the draft is final | Remove only text the plugin can safely identify from this round and restore the original selection where possible. Manual edits stop automatic updates |

If refinement changed the text, choose **Restore transcript** or press `Ctrl+Z` once in the draft to restore this round's full transcript. Recovery ends when you edit, send, change conversations, start another round, or revise with the separately installed Clarify Together plugin. Switching conversations during dictation ends the round and leaves visible text in the original conversation.

<a id="privacy-and-offline-use"></a>

## Data and privacy

- **Audio stays on your device.** The plugin saves no recordings and logs neither transcripts nor context. DSH manages the draft.
- **Cloud refinement sends text.** With your approval, once you stop and transcription finishes, the current conversation model receives the full transcript, an editing prompt and context. Context comes from the draft around the cursor and recent visible exchanges in this conversation at the start of dictation, up to 800 UTF-16 code units combined. Remote providers may charge for usage. Even before you send the chat message, `Esc`, **Use transcript** and **Restore transcript** cannot retract text already sent to the model.
- **Microphone permission and refinement approval are separate.** The plugin remembers each approved provider and model pair in DSH site storage (`localStorage`) across conversations and restarts. New pairs require approval. If storage is unavailable, approval lasts only for this run. When combined with a download, approval is saved only after verification succeeds.

<a id="model-and-resources"></a>

### Back up the model

1. Finish dictation or cancel the download and fully quit DSH. Look in `models/X-ASR-zh-en/160ms` inside the plugin folder, or check the directory specified by `DSH_DICTATION_MODELS` if set.
2. Copy existing files, including partial downloads (`.part`), to a writable directory outside the plugin folder such as `D:\DSHModels\160ms`. A complete model contains `encoder-160ms.onnx`, `decoder-160ms.onnx`, `joiner-160ms.onnx` and `tokens.txt`.
3. To reuse the model across versions, set the Windows user environment variable `DSH_DICTATION_MODELS` to the directory directly containing those files, then start DSH. The variable only selects the location. It won't move files. Keep your existing path if you already use a separate cache.

## Uninstall and roll back

**[Back up the model](#back-up-the-model) before uninstalling.** Reopen DSH, disable and uninstall the plugin, then restart DSH. To return to Local Dictation, install [0.2.3](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.2.3) after removing the new package and restarting. Restart again after installation.

The separate cache and site approvals may remain. If you no longer need the model, check that no other installation uses the directory before removing the model files, partial downloads and custom environment variable. Keep personal settings and unrelated site data.

## FAQ

**Why did I get only a transcript? Can I work offline?**

Once downloaded, the speech model works offline. If no conversation model is available at the start, this round stays local and the plugin won't submit it later. A timeout or incomplete response leaves the transcript intact without switching services. For offline refinement, first select a conversation model that runs locally without internet access.

**Why am I prompted to download again after an update?**

Check that DSH can read the variable at startup and that all four files sit directly in that directory. Keep `.part` files to resume when prompted. If the server doesn't support resuming, that file downloads again from the beginning.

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

A third-party plugin maintained by ChosenEcho · [MIT license](LICENSE) · [Model and dependency notices](THIRD-PARTY-NOTICES.md)
