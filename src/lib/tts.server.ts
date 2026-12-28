import fs from "fs";
import path from "path";
import { GoogleGenAI, Modality } from "@google/genai";
import {
  MALU_VOICE_ID,
  MALU_TTS_NEUTRAL_STYLE_PT,
  MALU_TTS_NEUTRAL_STYLE_EN,
  sanitizeSpeechText,
} from "./maluVoice.js";

export const getGeminiApiKey = (customKey?: string): string => {
  return (
    customKey ||
    process.env.GEMINI_API_KEY ||
    process.env.API_KEY ||
    process.env.VITE_GEMINI_API_KEY ||
    process.env.VITE_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    process.env.VITE_GOOGLE_API_KEY ||
    process.env.NEXT_PUBLIC_GEMINI_API_KEY ||
    ""
  ).trim();
};

export const hasGeminiApiKey = (customKey?: string): boolean => Boolean(getGeminiApiKey(customKey));

function wrapPcmInWavBuffer(pcmBase64: string, sampleRate = 24000): Buffer {
  const pcmBuffer = Buffer.from(pcmBase64, "base64");
  const pcmLength = pcmBuffer.length;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmLength, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmLength, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function synthesizeLiveAoede(
  cleanText: string,
  apiKey: string,
  language: string = "pt-BR"
): Promise<string | null> {
  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });

  return new Promise((resolve) => {
    const audioBuffers: Buffer[] = [];
    let timeout: ReturnType<typeof setTimeout> | null = null;
    let inactivityTimeout: ReturnType<typeof setTimeout> | null = null;
    let liveSession: any = null;
    let resolved = false;

    const finalize = () => {
      if (resolved) return;
      resolved = true;
      if (timeout) clearTimeout(timeout);
      if (inactivityTimeout) clearTimeout(inactivityTimeout);
      try {
        liveSession?.close();
      } catch {
        // ignore close failure
      }

      if (audioBuffers.length > 0) {
        const combined = Buffer.concat(audioBuffers);
        if (combined.length < 320) {
          resolve(null);
          return;
        }
        const header = Buffer.alloc(44);
        header.write("RIFF", 0);
        header.writeUInt32LE(36 + combined.length, 4);
        header.write("WAVE", 8);
        header.write("fmt ", 12);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(1, 22);
        header.writeUInt32LE(24000, 24);
        header.writeUInt32LE(24000 * 2, 28);
        header.writeUInt16LE(2, 32);
        header.writeUInt16LE(16, 34);
        header.write("data", 36);
        header.writeUInt32LE(combined.length, 40);
        const fullWav = Buffer.concat([header, combined]);
        resolve(`data:audio/wav;base64,${fullWav.toString("base64")}`);
      } else {
        resolve(null);
      }
    };

    const maxTimeoutMs = Math.min(12000, Math.max(8000, cleanText.length * 150));
    timeout = setTimeout(finalize, maxTimeoutMs);

    ai.live
      .connect({
        model: "gemini-3.8-live",
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: MALU_VOICE_ID } },
          },
          systemInstruction: `You are Nuci, the NutriAI virtual assistant. Speak the requested text strictly in ${language} in a calm, steady, natural female voice with no laughter, no sighs, no acting, and no sound effects, reading every sentence completely without adding extra words.`,
        },
        callbacks: {
          onmessage: (msg: any) => {
            const parts = msg.serverContent?.modelTurn?.parts;
            if (parts) {
              for (const part of parts) {
                if (part.inlineData?.data) {
                  audioBuffers.push(Buffer.from(part.inlineData.data, "base64"));
                  if (inactivityTimeout) clearTimeout(inactivityTimeout);
                  inactivityTimeout = setTimeout(finalize, 4000);
                }
              }
            }
            if (msg.serverContent?.turnComplete || msg.serverContent?.generationComplete) {
              setTimeout(finalize, 300);
            }
          },
          onerror: (err: any) => {
            console.info("[Live Aoede] Session error:", err?.message || err);
            finalize();
          },
          onclose: () => {
            finalize();
          },
        },
      })
      .then((session) => {
        liveSession = session;
        const isPtPrompt = (language || 'pt-BR').toLowerCase().startsWith('pt');
        session.sendRealtimeInput({
          text: isPtPrompt
            ? `Leia integralmente em voz feminina calma e natural, sem risadas e sem pausas teatrais: ${cleanText}`
            : `Read every word completely in a calm, natural female voice, with no laughter or theatrical sighs: ${cleanText}`,
        });
      })
      .catch((err) => {
        console.info("[Live Aoede] Connection err:", err?.message || err);
        finalize();
      });
  });
}

const ttsServerCache = new Map<string, string>();

const resolveBrandWavPath = (): string | null => {
  const candidates = [
    path.resolve(process.cwd(), "public", "audio", "nutri_ai_malu.wav"),
    "./public/audio/nutri_ai_malu.wav",
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // ignore fs error
    }
  }
  return null;
};

export const textToSpeech = async (
  text: string,
  language: string = "pt-BR",
  options?: { model?: string; voiceName?: string; emotion?: string; style?: string }
): Promise<string | null> => {
  const cleanText = sanitizeSpeechText(text);
  const normalized = cleanText.toLowerCase();
  const isPt = (language || "pt-BR").toLowerCase().startsWith("pt");
  const targetVoiceName = MALU_VOICE_ID;

  const cacheKey = `v7_${language || "pt-BR"}_${targetVoiceName}_${options?.model || "default"}_${normalized.replace(/[^a-zA-Z0-9]/g, "").substring(0, 100)}`;
  if (ttsServerCache.has(cacheKey)) {
    return ttsServerCache.get(cacheKey)!;
  }

  // Instant pre-rendered Nuci brand audio for "Nutri AI"
  if (isPt && (normalized === "nutri ai" || normalized === "nutriai")) {
    try {
      const wavPath = resolveBrandWavPath();
      if (wavPath) {
        const buf = fs.readFileSync(wavPath);
        const dataUrl = `data:audio/wav;base64,${buf.toString("base64")}`;
        ttsServerCache.set(cacheKey, dataUrl);
        return dataUrl;
      }
    } catch {
      // fall through to Gemini TTS
    }
  }

  const apiKey = getGeminiApiKey();

  if (apiKey) {
    if (cleanText) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: { headers: { "User-Agent": "aistudio-build" } },
        });

        const preferredModel = options?.model || "gemini-3.8-flash-tts";
        const allowedTtsModels = [
          "gemini-3.8-flash-tts",
          "gemini-3.8-flash-lite-tts",
          "gemini-2.5-flash-preview-tts",
        ];
        const modelsToTry = [preferredModel, ...allowedTtsModels].filter(
          (v, i, a) => a.indexOf(v) === i && allowedTtsModels.includes(v)
        );

        let spokenText = cleanText;
        if (
          !isPt &&
          (/[áéíóúâêîôûãõçÁÉÍÓÚÂÊÎÔÛÃÕÇ]/.test(cleanText) ||
            /\b(como|você|voce|seu|sua|jantar|almoço|almoco|prato|refeição|refeicao|dica|meta|para|com|não|nao|uma|um|mais|menos|saudável|saudavel|hoje)\b/i.test(
              cleanText
            ))
        ) {
          try {
            const trResp = await ai.models.generateContent({
              model: "gemini-3.8-flash",
              contents: `Translate the following text into natural, spoken ${language}. Return ONLY the direct translation, nothing else, no markdown, no quotes:\n\n${cleanText}`,
            });
            const transResult = (trResp.text || "").replace(/^["']|["']$/g, "").trim();
            if (transResult && transResult.length > 3) {
              spokenText = transResult;
            }
          } catch {
            // fallback to original cleanText
          }
        }

        const voiceStyle = isPt ? MALU_TTS_NEUTRAL_STYLE_PT : MALU_TTS_NEUTRAL_STYLE_EN;

        for (const model of modelsToTry) {
          const maxRetries = 2;
          for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
              if (attempt > 0) {
                const delayMs = 250 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 100);
                await new Promise((r) => setTimeout(r, delayMs));
              }

              let response: any;
              try {
                response = await ai.models.generateContent({
                  model,
                  contents: {
                    parts: [
                      {
                        text: spokenText,
                        speechMetadata: {
                          style: voiceStyle,
                        },
                      } as any,
                    ],
                  },
                  config: {
                    responseModalities: [Modality.AUDIO],
                    speechConfig: {
                      voiceConfig: {
                        prebuiltVoiceConfig: { voiceName: targetVoiceName },
                      },
                    },
                  },
                });
              } catch (schemaErr: any) {
                const schemaMsg = String(schemaErr?.message || "");
                if (
                  schemaMsg.includes("INVALID_ARGUMENT") ||
                  schemaMsg.includes("400") ||
                  schemaMsg.includes("speechMetadata")
                ) {
                  response = await ai.models.generateContent({
                    model,
                    contents: [{ parts: [{ text: spokenText }] }],
                    config: {
                      responseModalities: [Modality.AUDIO],
                      speechConfig: {
                        voiceConfig: {
                          prebuiltVoiceConfig: { voiceName: targetVoiceName },
                        },
                      },
                    },
                  });
                } else {
                  throw schemaErr;
                }
              }

              const parts = response.candidates?.[0]?.content?.parts || [];
              let base64Audio: string | null = null;
              for (const p of parts) {
                if (p.inlineData?.data) {
                  base64Audio = p.inlineData.data;
                  break;
                }
              }

              if (base64Audio) {
                const rawBuf = Buffer.from(base64Audio, "base64");
                if (rawBuf.length < 200) {
                  continue;
                }

                const finalWavBuf =
                  rawBuf.slice(0, 4).toString("ascii") === "RIFF"
                    ? rawBuf
                    : wrapPcmInWavBuffer(base64Audio, 24000);

                const b64 = finalWavBuf.toString("base64");
                const dataUrl = `data:audio/wav;base64,${b64}`;
                ttsServerCache.set(cacheKey, dataUrl);
                return dataUrl;
              }
            } catch (modelErr: any) {
              const msg = String(modelErr?.message || "");
              const isTransient =
                msg.includes("503") ||
                msg.includes("UNAVAILABLE") ||
                msg.includes("high demand") ||
                msg.includes("temporary") ||
                msg.includes("429") ||
                msg.includes("RESOURCE_EXHAUSTED") ||
                msg.includes("500") ||
                msg.includes("502") ||
                msg.includes("504");

              if (isTransient) {
                if (attempt < maxRetries) continue;
                console.info(`[TTS Engine] Model ${model} transient limit reached. Trying next model...`);
              } else {
                console.warn(`[TTS Engine] Error with model ${model}:`, msg);
                break;
              }
            }
          }
        }

        const liveAudio = await synthesizeLiveAoede(spokenText, apiKey, language);
        if (liveAudio) {
          ttsServerCache.set(cacheKey, liveAudio);
          return liveAudio;
        }

        // Fallback via v1beta Interactions API (gemini-3.8-flash-lite-tts) preserving Aoede voice
        try {
          const audioAi = new GoogleGenAI({
            apiKey,
            apiVersion: "v1beta",
            httpOptions: { headers: { "User-Agent": "aistudio-build" } },
          });
          if ((audioAi as any)?.interactions?.create) {
            const interaction: any = await (audioAi as any).interactions.create({
              model: "gemini-3.8-flash-lite-tts",
              input: [
                {
                  type: "text",
                  text: spokenText,
                  annotations: [{ type: "speech_metadata", style: voiceStyle }],
                },
              ],
              response_format: { type: "audio" },
              generation_config: {
                speech_config: [
                  {
                    language: isPt ? "pt-BR" : "en-US",
                    voice: targetVoiceName,
                  },
                ],
              },
              store: false,
            });
            const b64Out = interaction?.output_audio?.data;
            if (b64Out) {
              const outBuf = Buffer.from(b64Out, "base64");
              const wavBuf =
                outBuf.slice(0, 4).toString("ascii") === "RIFF"
                  ? outBuf
                  : wrapPcmInWavBuffer(b64Out, 24000);
              const dataUrl = `data:audio/wav;base64,${wavBuf.toString("base64")}`;
              ttsServerCache.set(cacheKey, dataUrl);
              return dataUrl;
            }
          }
        } catch (v1betaErr: any) {
          console.info("[TTS Engine] v1beta interactions fallback notice:", v1betaErr?.message || v1betaErr);
        }
      } catch (error: any) {
        console.warn("[TTS Engine] Gemini TTS pipeline error:", error?.message || error);
      }
    }
  }

  return null;
};
