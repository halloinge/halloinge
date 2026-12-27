import { configuredAnalysisModel, analysisCompletionOptions } from './analysis-models.js';
import { summarizeOpenAiUsage } from './openai-usage.js';
import { OpenAI, toFile } from 'openai';
import { Readable } from 'stream';
import Ai from './ai.model.js';
import * as detectionEventsService from '../detectionEvents/detectionEvents.service.js';
import * as aiUsageService from '../aiUsage/aiUsage.service.js';
import { providerKey } from '../providerKeys/store.js';
import { ApiError, logger, devicesService } from '@internetderdinge/api';

async function openAiClient() {
  const apiKey = await providerKey('openai');
  if (!apiKey) throw new ApiError(503, 'OpenAI is not configured');
  return new OpenAI({ apiKey });
}

type DetectType = 'intake' | 'fall';

interface QuestionConfig {
  prompt: string;
  promptSystem: string;
  promptAnalyseObservation: string;
  promptAnalyse: string;
}

const questions: Record<DetectType, QuestionConfig> = {
  intake: {
    prompt: `
Please examine the image sequence and determine if the person shown is placing their medication into their mouth.`,
    promptSystem: `You are a care taker observing a patient.
The patient is an elderly person who lives alone and has a daily routine.
You are observing the patient through a camera in his home.
You are trying to determine if the patient is taking the medication.
You have a series of images of the patient in his home.
You need to determine if the patient is taking his medication.
You need to provide feedback to the patient in German.`,
    promptAnalyseObservation: `Return only a single JSON object (no additional text or markdown) in this exact format:
Check if the person is doing something else with the hands and not taking the pills.

{
  "answer": "DIRECT_FEEDBACK_TO_THE_PERSON_IN_GERMAN",
  "reason": "REASON_FOR_YOUR_OBSERVATION"
}`,
    promptAnalyse: `Add the probability of how likely it is that the person is taking their pills to the JSON object.
{
  "probability": PERCENTAGE_FROM_1_TO_100
}`,
  },
  fall: {
    prompt: `
Please examine the image sequence and determine if the person shown is fallen.`,
    promptSystem: `You are a care taker observing a patient.
The patient is an elderly person who lives alone and has a daily routine.
You are observing the patient through a camera in his home.
You are trying to determine if he has fallen.
You have a series of images in his home. You need to provide feedback to the patient in German.`,
    promptAnalyseObservation: `Return only a single JSON object (no additional text or markdown) in this exact format:
Check if the person has fallen and needs help.

{
  "answer": "DIRECT_FEEDBACK_TO_THE_PERSON_IN_GERMAN",
  "reason": "REASON_FOR_YOUR_OBSERVATION"
}`,
    promptAnalyse: `Add the probability of how likely it is that the person has fallen to the JSON object.
{
  "probability": PERCENTAGE_FROM_1_TO_100
}`,
  },
};

interface AnalyseVideoArgs {
  detect: DetectType;
  images: string[];
  organization: string;
  modelChoice?: string;
}

interface AiResponse {
  probability?: number;
  answer?: string;
  reason: string;
  aiUsage?: Record<string, unknown>;
}

export const analyseVideo = async ({ detect, images, organization, modelChoice }: AnalyseVideoArgs): Promise<AiResponse | undefined> => {
  const model = configuredAnalysisModel(modelChoice && modelChoice !== 'default' ? modelChoice : process.env.OPENAI_ANALYSIS_MODEL, 'gpt-4o');
  const openai = await openAiClient();
  const reservation = await aiUsageService.createReservation({
    organization,
    provider: 'openai',
    model,
    feature: `legacy-video-analysis:${detect}`,
    source: 'companion-api',
    estimatedCostEur:
      Math.round((model === 'gpt-6-astra' ? 0.3 + images.length * 0.15 : 0.03 + images.length * 0.03) * 100) / 100,
  });
  const imageList = images.map((url) => ({
    type: 'image_url' as const,
    image_url: { url },
  }));

  let resp;
  try {
    resp = await openai.chat.completions.create({
      model,
      messages: [
        { role: 'system', content: questions[detect].promptSystem },
        {
          role: 'user',
          content: [{ type: 'text' as const, text: questions[detect].prompt }, ...imageList],
        },
        { role: 'user', content: questions[detect].promptAnalyseObservation },
        { role: 'user', content: questions[detect].promptAnalyse },
        { role: 'user', content: 'Output only JSON. Do not output markdown.' },
      ],
      ...(model === 'gpt-6-astra' ? analysisCompletionOptions(model, 1024) : { max_tokens: 1024 }),
    });
  } catch {
    await aiUsageService.releaseReservation({ organization, reservationId: reservation.reservationId });
    throw new ApiError(502, 'Analysis unavailable');
  }

  const aiUsage = summarizeOpenAiUsage({
    model: resp.model || model,
    serviceTier: resp.service_tier,
    usage: resp.usage || { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
  })!;
  await aiUsageService.settleReservation({
    organization,
    reservationId: reservation.reservationId,
    usage: aiUsage,
  });

  const text = resp.choices?.[0]?.message?.content ?? '';

  try {
    const parsed = JSON.parse(text) as AiResponse;
    return { ...parsed, aiUsage };
  } catch {
    logger.error('Invalid JSON in analysis response');
    return undefined;
  }
};

interface GenerateTextArgs {
  audio: string; // base64
}

export const generateText = async ({ audio }: GenerateTextArgs): Promise<{ text: string }> => {
  const openai = await openAiClient();
  const audioBuffer = Buffer.from(audio, 'base64');
  const converted = await toFile(Readable.from(audioBuffer), 'audio.webm');
  const transcription = await openai.audio.transcriptions.create({
    file: converted,
    model: 'whisper-1',
    language: 'de',
  }).catch(() => { throw new ApiError(502, 'Transcription unavailable'); });

  return { text: transcription.text };
};

export const logAiRequest = async (data: {
  type: string;
  deviceId?: string;
  meta: Record<string, any>;
  calendarEntries?: string[];
  patient?: string;
  organization?: string;
  event?: Parameters<typeof detectionEventsService.createFromDeviceLog>[0]['event'];
}): Promise<any> => {
  const device: any = data.deviceId ? await devicesService.getById(data.deviceId) : null;
  const organization = String(device?.organization || data.organization || '') || undefined;
  const aiLogDatabase = await Ai.create({
    device: data.deviceId,
    kind: data.type,
    meta: data.meta,
    patient: data.patient,
    organization,
    calendarEntries: data.calendarEntries ?? [],
  });
  if (data.deviceId) {
    await detectionEventsService.createFromDeviceLog({
      deviceId: data.deviceId,
      patient: data.patient,
      organization,
      event: data.event,
    });
  }
  return aiLogDatabase;
};

export const getAiByDeviceId = async (filter: any, options: any): Promise<any> => {
  const aiData = await Ai.paginate(filter, options);
  return aiData;
};
