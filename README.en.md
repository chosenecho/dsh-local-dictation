# Local Dictation for DeepSeek Harness

Dictate Mandarin, English or mixed speech directly into a DSH conversation. X-ASR transcribes locally while you speak. When you stop, the selected conversation model edits the complete transcript once. Review the draft before sending it yourself.

**Platform** · Windows x64, tested on DSH Desktop `0.3.0-rc.4`. Controls are in Chinese.

## Installation

Enable **Custom plugin indexes** under Experimental plugins, then open **Plugins → Discover → Add index source**. Paste the following URL and install **Local Dictation** from `ChosenEcho/dsh-local-dictation`.

```text
https://raw.githubusercontent.com/ChosenEcho/dsh-local-dictation/main/index.json
```

Alternatively, use `git+https://github.com/ChosenEcho/dsh-local-dictation.git#v0.1.0` as the plugin source. The repository includes prebuilt entries. On first use, click the microphone to download and verify the [X-ASR model](https://huggingface.co/GilgameshWind/X-ASR-zh-en) (about 615 MB). Start dictation again and grant microphone access.

## Controls and privacy

- Click the microphone or press **Ctrl+M** in the conversation input. Pending text stays translucent across pauses.
- Click again, press **Ctrl+M** or press **Enter** to stop. **Esc** cancels recording or editing. Only the dictation range is replaced. Messages are never sent automatically.
- Audio stays local. The plugin does not save recordings or log transcripts. DSH manages the draft. The local recognizer preloads at startup and stays in memory until you disable the plugin or exit DSH.
- **A remote conversation model receives the full transcript, an editing prompt and up to 800 characters of visible context after you stop.** Context can include recent messages and nearby draft text. Usage charges may apply. Cancelling cannot retract a request already sent.
- For offline editing, prepare the ASR model and use a local conversation model. If editing fails or times out, the original transcript is kept.

[Chinese documentation](README.md) · [MIT license](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES.md)
