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

Choose **ลองเดโม** beside the video picker to open the Chicken food-chain clip. In the editor, choose **สร้างร่างด้วย AI · เดโม** to load 16 prepared Thai drafts that follow the scene and explain the food chain. Review and approve the cues, then generate the bundled voices, turn on AD, and download the mixed MP4. The demo stores edits and approvals in the current browser, so Vercel instances can serve requests independently. The bundled narration from [PyThaiNLP MakHamTTS](https://huggingface.co/pythainlp/MakHamTTS) supports the supplied text and timing edits without AI credentials. Export the MP4 to share the result. Upload projects can use a configured TTS provider for custom text.

## Folder structure

- `frontend/app/` is the Next.js App Router. `frontend/components/` contains the landing page, upload, projects, editor, timeline, playback, and delivery React components.
- `frontend/app/api/[...path]/route.js` forwards same-origin requests to the backend. It streams uploads, media ranges, and downloads.
- `backend/` contains the standalone Node.js API, SQLite migrations, private demo media, FFmpeg pipeline, and optional AI adapters.
- `shared/` contains narration timing and approval rules used by both layers.
- `data/` holds existing projects, uploads, and approvals. The migration uses the same schema, cookie, and project routes. Keep the same browser origin and data directory to retain project access.

The root launcher runs Next.js on port 3000 and binds the backend privately to loopback on port 3101. Set `PORT` or `BACKEND_PORT` to change either port.

## Configure live AI and Thai speech

```sh
cp .env.example .env
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
```

Set `PYTHON_BIN=.venv/bin/python`, `OPENAI_API_KEY`, `VISION_MODEL`, and `TTS_MODEL` in the root `.env`. The backend sends selected video frames to the vision provider and sends approved narration text to the speech provider. AI drafts require human approval before speech generation and export. To draft for an existing project, open its review workspace and choose **ร่างคำบรรยายด้วย AI**. The app asks before sending selected frames and adds drafts only in unoccupied intervals, preserving existing descriptions and approvals. Use `DEMO_MODE=1` to disable cloud analysis. The speech adapter can be independently configured. On macOS, `LOCAL_TTS=1` can enable the installed Kanya system voice when cloud speech is disabled.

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

The root `vercel.json` runs the bundled Chicken demo on Vercel using the existing container service. The container reads the bundled media and renders each download from the cue timing supplied by the browser. For uploads and shareable project links, use a persistent backend. Configure the Next.js project with Root Directory `frontend` and include source files outside it so the build can import `shared/`. Run the Docker image on a container host with a persistent volume at `/app/data`. For a media-only process, override its command with `node backend/index.js` and set `HOST=0.0.0.0`, the host's required `PORT`, `SECURE_COOKIE=1`, and `DEMO_MODE=1`. Set both `AD_BACKEND_URL` and `AD_MEDIA_ORIGIN` to the backend HTTPS origin in Vercel before building. Use a separate backend volume for Preview and Production. See the [pitch deployment plan](PITCH-DEMO-PLAN.md) for the release checks.

IBM Plex Sans Thai is bundled under the [SIL Open Font License](frontend/public/IBM-Plex-Sans-Thai-OFL.txt).
