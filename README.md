# AD Copilot

AD Copilot (ผู้ช่วยสร้างเสียงบรรยายภาพภาษาไทย) turns video descriptions into an approved, synchronized Thai audio track. It pairs a public cinematic landing page with a focused editing studio.

## Run locally

Install Node.js 22.16 or newer, FFmpeg, and FFprobe. Install Python when configuring AI speech detection.

```sh
npm ci --prefix frontend
npm run dev
```

Open [AD Copilot](http://127.0.0.1:3000). Drag a video onto the home page or choose **เลือกวิดีโอ**. The file follows you into project setup, where you can preview it, name the project, and confirm usage rights. Accepted formats are MP4, MOV, and WebM, up to 200 MB and ten minutes.

The **ทดลองโครงการตัวอย่าง** button opens a real demo project. Approve a sample segment, open **ดูตัวอย่างและส่งออก**, generate the bundled narration, then turn on **AD** in the preview. Demo uploads use real files, measured audio and scene information, and manual narration editing. The demo project includes pre-recorded clips for its original captions.

## Folder structure

- `frontend/app/` is the Next.js App Router. `frontend/components/` contains the landing page, upload, projects, editor, timeline, playback, and delivery React components.
- `frontend/app/api/[...path]/route.js` forwards same-origin requests to the backend. It streams uploads, media ranges, and downloads.
- `backend/` contains the standalone Node.js API, SQLite migrations, private demo media, FFmpeg pipeline, and optional AI adapters.
- `shared/` contains narration timing and approval rules used by both layers.
- `data/` holds existing projects, uploads, and approvals. The migration uses the same schema, cookie, and project routes. Keep the same browser origin and data directory to retain project access.

The root launcher runs Next.js on port 3000 and binds the backend privately to loopback on port 3101. Set `PORT` or `BACKEND_PORT` to change either port.

## Configure AI drafting and Thai speech

```sh
cp .env.example .env
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
```

Set `PYTHON_BIN=.venv/bin/python` in the root `.env`. To draft with Ollama, start Ollama, run `ollama pull gemma3:4b`, and set `OLLAMA_URL=http://127.0.0.1:11434`. To draft with OpenAI, leave `OLLAMA_URL` unset and set `OPENAI_API_KEY` and `VISION_MODEL`. Use `DEMO_MODE=1` to disable AI drafting.

Choose whether to draft with AI when uploading a video. You can also open an existing project and choose **ร่างคำบรรยายด้วย AI**. The backend sends only selected frames to the configured vision provider and adds drafts in unoccupied intervals. AI drafts require human approval before speech generation and export.

For Thai speech, set `AZURE_SPEECH_REGION` and `AZURE_SPEECH_KEY` for an Azure Speech resource, or set `OPENAI_API_KEY` and `TTS_MODEL` for OpenAI speech. On macOS, set `LOCAL_TTS=1` to use the installed Kanya voice when no cloud speech provider is configured. Cloud providers receive the approved narration text.

The editor supports frame seeking, editable narration intervals, audio peaks, scene cuts, and candidate narration windows. The player uses the video clock to synchronize narration with play, seek, and speed changes. Downloads include TXT, JSON, WAV, and mixed MP4. Viewer links are read-only and revocable.

## Build, test, and deploy

```sh
npm run build
npm test
npm start
```

The test suite requires FFmpeg, FFprobe, and permission to bind a loopback port. For container deployment:

```sh
docker build -t ad-copilot .
docker volume create ad-copilot-data
docker run --rm --env-file .env -e HOST=0.0.0.0 -e PORT=3000 -e DATA_DIR=/app/data \
  -e PYTHON_BIN=/opt/ad-venv/bin/python -p 127.0.0.1:3000:3000 \
  -v ad-copilot-data:/app/data ad-copilot
```

For separate processes, run the backend from the repository root with `PORT=3101 npm run backend` and start the built frontend with `AD_BACKEND_URL=http://127.0.0.1:3101 npm --prefix frontend run start`. Set the backend URL to the private service address when the two processes run on different hosts. Expose the frontend over HTTPS, set `SECURE_COOKIE=1`, and provide a persistent backend data volume. The reverse proxy should support 200 MB request bodies and long-running exports. One backend process should own each SQLite data directory.

## Deploy an invite-only beta on a Linux VM

1. Install Docker with Compose on the VM. Point a DNS hostname to the VM and allow inbound TCP ports 80 and 443 for Caddy's HTTPS setup. Keep the app and Ollama ports private.
2. Copy `.env.example` to `.env.cloud` on the VM and restrict it with `chmod 600 .env.cloud`. Set `PUBLIC_HOST` to the DNS hostname and enter the region and key for your Azure Speech resource. Use the F0 tier if staying within its free quota.
3. Run `docker run --rm -it caddy:2 caddy hash-password` and enter the beta password when prompted. Paste the bcrypt result in single quotes as `BETA_PASSWORD_HASH` in `.env.cloud`. Give only invited testers the beta username and password.
4. Start Ollama and download the model before accepting AI jobs. If you change `OLLAMA_MODEL`, pull the matching model.

   ```sh
   docker compose --env-file .env.cloud up -d --wait ollama
   docker compose --env-file .env.cloud exec ollama ollama pull gemma3:4b
   docker compose --env-file .env.cloud up -d --build
   ```

5. Open the HTTPS URL from another device. Upload a short clip, draft with AI, edit and approve the script, generate Thai speech, and try both playback modes. Verify that a second browser can open a viewer link without beta credentials and that revoking the link blocks playback.

The deployment limits uploads to 20 active uploaded projects and allows one upload or video analysis job at a time by default. Set `MAX_UPLOAD_PROJECTS` and `MAX_VIDEO_JOBS` in `.env.cloud` to adjust these limits. Caddy protects the studio with the shared beta login. Individual projects still use the browser's session cookie. Anyone with an active viewer link can watch that project. Back up the `project-data` volume, which holds SQLite and project media, and keep it when updating containers.

IBM Plex Sans Thai is bundled under the [SIL Open Font License](frontend/public/IBM-Plex-Sans-Thai-OFL.txt).
