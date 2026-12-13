// Narration with ElevenLabs text-to-speech: one MP3 per scene in out/vo/<id>.mp3.
// Reads ELEVENLABS_API_KEY from the environment or from ../.env (gitignored). Skips scenes whose
// text hasn't changed since the last run (out/vo/<id>.txt), so re-runs only pay for edits.
import fs from "node:fs";

const here = new URL(".", import.meta.url).pathname;
const envFile = here + "../.env";
if (!process.env.ELEVENLABS_API_KEY && fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split("\n")) {
    const m = line.match(/^\s*ELEVENLABS_API_KEY\s*=\s*"?([^"\s]+)"?/);
    if (m) process.env.ELEVENLABS_API_KEY = m[1];
  }
}
const KEY = process.env.ELEVENLABS_API_KEY;
if (!KEY) { console.error("Set ELEVENLABS_API_KEY (env or caatinga-rwa/.env)"); process.exit(1); }

const { voice, scenes } = JSON.parse(fs.readFileSync(here + "scenes.json", "utf8"));
const OUT = here + "out/vo/";
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);

for (const [i, s] of scenes.entries()) {
  if (only.length && !only.includes(s.id)) continue;
  const mp3 = `${OUT}${s.id}.mp3`, txt = `${OUT}${s.id}.txt`;
  if (fs.existsSync(mp3) && fs.existsSync(txt) && fs.readFileSync(txt, "utf8") === s.say) { console.log("=", s.id); continue; }
  const body = {
    text: s.say,
    model_id: voice.model_id,
    voice_settings: { stability: voice.stability, similarity_boost: voice.similarity_boost, style: voice.style, use_speaker_boost: true, speed: voice.speed },
    previous_text: scenes[i - 1]?.say,
    next_text: scenes[i + 1]?.say,
  };
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice.voice_id}?output_format=mp3_44100_192`, {
    method: "POST", headers: { "xi-api-key": KEY, "content-type": "application/json", accept: "audio/mpeg" }, body: JSON.stringify(body),
  });
  if (!r.ok) { console.error("✖", s.id, r.status, (await r.text()).slice(0, 300)); process.exit(1); }
  fs.writeFileSync(mp3, Buffer.from(await r.arrayBuffer()));
  fs.writeFileSync(txt, s.say);
  console.log("✔", s.id);
}
