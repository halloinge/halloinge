import { providerKey } from '../providerKeys/store.js';
import { logger } from '@internetderdinge/api';
import type { Request, Response } from 'express';
import { ElevenLabsClient, play } from 'elevenlabs';

export const generateAudio = async (
    req: Request,
    res: Response
): Promise<void> => {
    try {
        const apiKey = await providerKey('elevenlabs');
        if (!apiKey) {
            res.status(503).json({ error: 'ElevenLabs ist noch nicht eingerichtet.' });
            return;
        }
        const eleven = new ElevenLabsClient({ apiKey });

        const { voices } = await eleven.voices.getAll();
        let voiceId = 'cgSgspJ2msm6clMCkdW9'; // default
        const requestedVoice = req.query.voice?.toString().toLowerCase() ?? null;

        if (requestedVoice) {
            const found = voices.find(
                v =>
                    v.voice_id.toLowerCase() === requestedVoice ||
                    v.name?.toLowerCase() === requestedVoice
            );
            if (found) voiceId = found.voice_id;
        }

        const text = req.body.text?.toString() || 'Hello world!';
        const modelId = 'eleven_multilingual_v2';
        const audioStream = await eleven.textToSpeech.convertAsStream(
            voiceId,
            { text, model_id: modelId }
        );

        // If you want to stream back to the client:
        // res.setHeader('Content-Type', 'audio/mpeg');
        // return audioStream.pipe(res);

        await play(audioStream);
    } catch {
        logger.error('Error synthesizing speech');
        res.status(500).json({ error: 'Error synthesizing speech' });
    }
};
