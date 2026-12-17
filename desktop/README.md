# Steward for desktop

Steward on your Mac or Windows PC:

- **The full Steward app** in its own window (chats, projects, connectors, everything on agent-steward.com).
- **Talk to Steward** from anywhere: press **⌘⇧Space** (Mac) or **Ctrl+Shift+Space** (Windows), or click the tray / menu-bar icon. Type, or click the mic and speak. You see what he's doing live ("Thinking 6s", "Running a command 1m 10s", tokens used), and he can read replies aloud.
- **Desktop notifications** for his messages (alerts, finished jobs, project updates).
- **Start when I log in** from the tray menu.

## Voice on NVIDIA hardware (Riva / NIM)

On a Windows or Linux PC with an NVIDIA RTX graphics card (or an NVIDIA cloud GPU), run NVIDIA's speech services:

```bash
export NGC_API_KEY=<your key from ngc.nvidia.com>
docker login nvcr.io -u '$oauthtoken' -p "$NGC_API_KEY"
# Listening (speech to text)
docker run -d --gpus all --shm-size=8GB -e NGC_API_KEY -p 9000:9000 -p 50051:50051 nvcr.io/nim/nvidia/parakeet-1-1b-ctc-en-us:latest
# Speaking (text to speech), on another port
docker run -d --gpus all --shm-size=8GB -e NGC_API_KEY -p 9001:9000 -p 50052:50051 nvcr.io/nim/nvidia/magpie-tts-multilingual:latest
```

Then in Steward's Talk panel → **Settings**, put the server address (for example `http://192.168.1.50:9000`), press **Test**, pick a voice, and **Save**. Steward will then listen and speak on your NVIDIA hardware. Leave it empty to use your Steward voice account instead.

Check the exact image names for your GPU at build.nvidia.com (Speech) before running them.

## Build

```bash
npm install
npm run check
npm run dist:mac    # or dist:win
```

The GitHub workflow `.github/workflows/desktop.yml` builds the Mac and Windows installers on every push to `desktop/` and posts them to the "Steward for desktop" release.
