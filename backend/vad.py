"""Return speech-free windows using WebRTC VAD on FFmpeg's PCM output."""
import json
import sys
import wave

import webrtcvad

detector = webrtcvad.Vad(2)
windows = []
start = 0.0
time = 0.0
with wave.open(sys.argv[1], "rb") as audio:
    while frame := audio.readframes(480):
        if len(frame) < 960:
            break
        if detector.is_speech(frame, 16000):
            if time - start >= 2.4:
                windows.append([start, time])
            start = time + 0.03
        time += 0.03
if time - start >= 2.4:
    windows.append([start, time])
print(json.dumps(windows))
